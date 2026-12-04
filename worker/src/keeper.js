// Fuel keeper (testnet): every 10 minutes, look at every watcher Suuru's launchers created on Reactive Lasna, and top up
// any that is in debt or low, straight into Reactive's system contract (depositTo). A watcher in debt cannot react, so it
// cannot ask for fuel itself: this is the safety net. It can only ADD fuel to a watcher; it touches no vault and no money.
import { createWalletClient, createPublicClient, http, defineChain, parseAbi, parseEther, getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const LASNA = defineChain({ id: 5318007, name: "Reactive Lasna", nativeCurrency: { name: "lREACT", symbol: "lREACT", decimals: 18 }, rpcUrls: { default: { http: ["https://lasna-rpc.rnk.dev"] } } });
const SYS = "0x8888888888888888888888888888888888888888";
const LAUNCHERS = ["0x2d8983253568B363615fe1f5956813b8a6d848Ac", "0x5611aD187AB587B99006E8bEEc7a2BDE5bA382D1", "0xF9c9A8778859B093E0785b7125C806cd71C7b03C"];
const ABI = parseAbi([
  "function debt(address) view returns (uint256)",
  "function reserves(address) view returns (uint256)",
  "function depositTo(address) payable",
  "event Launched(address indexed vault, address indexed watcher, address indexed owner)",
]);
const LOW = parseEther("0.4");
const GIVE = parseEther("1");
const MAX_PER_RUN = 6;

export async function keeper(env, scheduledMs) {
  if (new Date(scheduledMs).getUTCMinutes() % 10 !== 5 || !env.SUURU_TG) return { keeper: "idle" };
  const pub = createPublicClient({ chain: LASNA, transport: http(undefined, { batch: { batchSize: 60 } }) });
  const st = (await env.SUURU_TG.get("keeper", "json")) || { cursor: "0", watchers: [] };
  const head = await pub.getBlockNumber();
  let from = BigInt(st.cursor);
  let changed = false;
  while (from <= head) {
    const to = from + 20000n > head ? head : from + 20000n;
    const logs = await pub.getLogs({ address: LAUNCHERS, event: ABI[3], fromBlock: from, toBlock: to });
    for (const l of logs) {
      const w = getAddress(l.args.watcher);
      if (!st.watchers.includes(w)) st.watchers.push(w), (changed = true);
    }
    from = to + 1n;
  }
  if (changed || head - BigInt(st.cursor) > 50000n) {
    st.cursor = String(head);
    await env.SUURU_TG.put("keeper", JSON.stringify(st));
  }
  const low = [];
  const reads = await Promise.all(
    st.watchers.map((w) =>
      Promise.all([
        pub.readContract({ address: SYS, abi: ABI, functionName: "debt", args: [w] }),
        pub.readContract({ address: SYS, abi: ABI, functionName: "reserves", args: [w] }),
      ]).catch(() => null),
    ),
  );
  st.watchers.forEach((w, k) => {
    const x = reads[k];
    if (x && (x[0] > 0n || x[1] < LOW)) low.push([w, x[0]]);
  });
  const wallet = createWalletClient({ account: privateKeyToAccount(env.OPS_KEY), chain: LASNA, transport: http() });
  const fed = [];
  for (const [w, d] of low.slice(0, MAX_PER_RUN)) {
    try {
      fed.push(await wallet.writeContract({ address: SYS, abi: ABI, functionName: "depositTo", args: [w], value: GIVE + d }));
    } catch (e) {
      console.error("keeper", w, e.message.slice(0, 120));
    }
  }
  return { keeper: { watchers: st.watchers.length, low: low.length, fed: fed.length } };
}
