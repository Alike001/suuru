// Fuel keeper: every 10 minutes, look at every watcher the CURRENT launcher created on Reactive Network (Lasna for testnet,
// mainnet for mainnet) and top up any that is in debt or low, straight into Reactive's system contract (depositTo).
// A watcher in debt cannot react, so it cannot ask for fuel itself: this is the safety net.
//
// Limits, so a busy pool can never drain the sponsor's money:
//  - only watchers of the current launcher, and only for MAX_AGE_DAYS after they are born;
//  - a daily spending cap per network (DAILY_MAX), then it stops until the next UTC day;
//  - it never feeds a vault that holds less than $1: an empty vault has nobody to protect;
//  - it can only ADD fuel to a watcher: it touches no vault and no money of any user.
import { createWalletClient, createPublicClient, http, defineChain, parseAbi, parseEther, getAddress, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const SYS = "0x8888888888888888888888888888888888888888";
const NETS = {
  lasna: {
    chain: defineChain({ id: 5318007, name: "Reactive Lasna", nativeCurrency: { name: "lREACT", symbol: "lREACT", decimals: 18 }, rpcUrls: { default: { http: ["https://lasna-rpc.rnk.dev"] } } }),
    launchers: ["0x7Df108f27de035d0e7890501C631E0011eA01C6B"],
    low: parseEther("0.5"),
    give: parseEther("1.5"),
    dailyMax: parseEther("40"),
    originRpc: "https://sepolia.base.org",
    // Wallets used by our own automated tests and recordings (not users): their watchers are never fed.
    ignoreOwners: [
      "0x185735cd57b4e4edacc5f1e4c77fcce51196cb42",
      "0x4fb04bca5eb059691ed96b938e86cadcef2d5a74",
      "0x574dd971cb2ce03d365173d2406450ec1711a195",
      "0x735b2e5ccf2cfd9d041e25741236915f5b6b607b",
      "0x750b43b96882bc1ffd75a6555bd94a6298eff669",
      "0xea75f66cc2559d2289dbcefd1350c1bc41e08d92",
      "0xeb83eed7e150065f7d0d390aab3da23d6844164e",
      "0xee0686d4b0626e6103d939d0598bd74627c16fe5",
      "0xf373e5451f4bbf42b272c9456426d7e59f0a1cff",
    ].map((a) => a.toLowerCase()),
  },
  mainnet: {
    chain: defineChain({ id: 1597, name: "Reactive Network", nativeCurrency: { name: "REACT", symbol: "REACT", decimals: 18 }, rpcUrls: { default: { http: ["https://mainnet-rpc.rnk.dev"] } } }),
    launchers: ["0xE115A5C0F92625729591f6d1f2BD627119479481"],
    low: parseEther("3"),
    give: parseEther("6"),
    dailyMax: parseEther("20"),
    // The first proof vault ran out of delivery fuel on purpose (the project's last funds); feeding its watcher would only burn the float.
    skip: ["0xD40EF7945178909bDe630aB6035c9f73374E69d0"],
    originRpc: "https://rpc.mainnet.chain.robinhood.com",
    ignoreOwners: [],
  },
};
const ABI = parseAbi([
  "function debt(address) view returns (uint256)",
  "function reserves(address) view returns (uint256)",
  "function depositTo(address) payable",
  "event Launched(address indexed vault, address indexed watcher, address indexed owner)",
]);
const VAULT_ABI = parseAbi(["function values() view returns (uint256[])"]);
const MIN_VALUE = 1_000_000n; // $1 in the vault's 6-decimal dollars
const MAX_AGE_DAYS = 10;
const MAX_PER_RUN = 6;

async function one(env, id, net, st, now) {
  const pub = createPublicClient({ chain: net.chain, transport: http(undefined, { batch: { batchSize: 60 } }) });
  const head = await pub.getBlockNumber();
  let from = BigInt(st.cursor);
  while (from <= head) {
    const to = from + 20000n > head ? head : from + 20000n;
    const logs = await pub.getLogs({ address: net.launchers, event: ABI[3], fromBlock: from, toBlock: to });
    for (const l of logs) {
      const a = getAddress(l.args.watcher);
      if (!st.watchers.some((w) => w.a === a)) st.watchers.push({ a, t: now, o: l.args.owner.toLowerCase(), v: l.args.vault });
    }
    from = to + 1n;
  }
  st.cursor = String(head);
  st.watchers = st.watchers.filter((w) => now - w.t < MAX_AGE_DAYS * 86400_000);

  const day = Math.floor(now / 86400_000);
  if (st.spent.day !== day) st.spent = { day, wei: "0" };
  let spent = BigInt(st.spent.wei);

  const reads = await Promise.all(
    st.watchers.map((w) =>
      Promise.all([
        pub.readContract({ address: SYS, abi: ABI, functionName: "debt", args: [w.a] }),
        pub.readContract({ address: SYS, abi: ABI, functionName: "reserves", args: [w.a] }),
      ]).catch(() => null),
    ),
  );
  const low = [];
  const origin = createPublicClient({ transport: http(net.originRpc) });
  for (let k = 0; k < st.watchers.length; k++) {
    const w = st.watchers[k];
    const x = reads[k];
    if ((net.skip || []).includes(w.a) || (net.ignoreOwners || []).includes(w.o)) continue;
    if (!x || !(x[0] > 0n || x[1] < net.low)) continue;
    // Fuel is for vaults that look after money: an empty one (for example after "Withdraw everything") is left to run down.
    try {
      const vals = await origin.readContract({ address: w.v, abi: VAULT_ABI, functionName: "values" });
      if (vals.reduce((a, b) => a + b, 0n) < MIN_VALUE) continue;
    } catch {
      continue; // cannot read the vault: do not spend on a guess
    }
    low.push([w.a, x[0]]);
  }
  const wallet = createWalletClient({ account: privateKeyToAccount(env.OPS_KEY), chain: net.chain, transport: http() });
  let fed = 0;
  for (const [a, d] of low.slice(0, MAX_PER_RUN)) {
    const amount = net.give + d;
    if (spent + amount > net.dailyMax) {
      console.error(`keeper ${id}: daily cap ${formatEther(net.dailyMax)} reached, not feeding ${a}`);
      break;
    }
    try {
      // Reactive's RPC rejects modern fee-style transactions ("Missing or invalid parameters"): send a legacy one, and wait for it
      // so the next deposit cannot collide on the nonce.
      const hash = await wallet.writeContract({ address: SYS, abi: ABI, functionName: "depositTo", args: [a], value: amount, type: "legacy", gasPrice: await pub.getGasPrice(), gas: 150_000n });
      await pub.waitForTransactionReceipt({ hash, timeout: 25_000 });
      spent += amount;
      fed++;
    } catch (e) {
      console.error(`keeper ${id}`, a, e.message.slice(0, 120));
    }
  }
  st.spent.wei = String(spent);
  return { watchers: st.watchers.length, low: low.length, fed, spentToday: formatEther(spent) };
}

export async function keeper(env, scheduledMs) {
  if (new Date(scheduledMs).getUTCMinutes() % 10 !== 5 || !env.SUURU_TG) return { keeper: "idle" };
  const all = (await env.SUURU_TG.get("keeper", "json")) || {};
  const out = {};
  for (const [id, net] of Object.entries(NETS)) {
    const st = all[id] && all[id].v2 && all[id].launchers?.join() === net.launchers.join() ? all[id] : null;
    const state = st || { v2: true, launchers: net.launchers, cursor: "0", watchers: [], spent: { day: 0, wei: "0" } };
    if (!st) {
      // first run for these launchers: look back a little, not from block 0
      const pub = createPublicClient({ chain: net.chain, transport: http() });
      state.cursor = String((await pub.getBlockNumber()) - (id === "mainnet" ? 6000n : 30000n));
    }
    try {
      out[id] = await one(env, id, net, state, scheduledMs);
    } catch (e) {
      console.error(`keeper ${id} failed: ${e.message.slice(0, 160)}`);
      out[id] = "error";
    }
    all[id] = state;
  }
  await env.SUURU_TG.put("keeper", JSON.stringify(all));
  return { keeper: out };
}
