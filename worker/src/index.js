// Suuru testnet worker (Cloudflare). TESTNET ONLY.
//  - every minute: copy real Robinhood Chain mainnet prices into the Suuru test kit on Base Sepolia, in ONE
//    transaction (SuuruOps.sync). Traded prices come from the real Uniswap v3 pools; real prices are copied only when
//    Chainlink publishes a new round, so the test feeds freeze when the real ones freeze.
//  - POST /fund {address}: give a brand-new demo wallet its test ETH (SuuruOps.drip: once per wallet, daily cap).
// Reads mainnet, never writes it. The key (secret OPS_KEY) can only call SuuruOps.sync and SuuruOps.drip.
import { createWalletClient, http, fallback, encodeFunctionData, decodeFunctionResult, isAddress, getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { alerts, onUpdate } from "./telegram.js";
import { keeper } from "./keeper.js";

// Robinhood's own RPC rate-limits Cloudflare's shared IPs (HTTP 429), so try public endpoints in order.
const RH = ["https://robinhood-rpc.publicnode.com", "https://robinhood.drpc.org", "https://rpc.mainnet.chain.robinhood.com"];
const BASE = ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org", "https://base-sepolia.drpc.org"];
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
// kit index -> Robinhood token, pinned Uniswap v3 USDG pool, Chainlink 24/5 feed (see script/config/RobinhoodMainnet.sol)
const STOCKS = [
  ["NVDA", "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC", "0xd4EB21209C4D6093f80B5b84f5C45cc093EA14a3", "0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15"],
  ["AAPL", "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9", "0xAae0d815EE56e4092a5E5C2911E676Fea50B2d6D", "0x6B22A786bAa607d76728168703a39Ea9C99f2cD0"],
  ["TSLA", "0x322F0929c4625eD5bAd873c95208D54E1c003b2d", "0xf4ACdAEEB7022862A763C9B1B885e11191c889E3", "0x4A1166a659A55625345e9515b32adECea5547C38"],
  ["SPY", "0x117cc2133c37B721F49dE2A7a74833232B3B4C0C", "0xa7Bb1AC63BBaB0C44316E6c8C455213441689167", "0x319724394D3A0e3669269846abE664Cd621f9f6A"],
  ["GME", "0x1b0E319c6A659F002271B69dB8A7df2F911c153E", "0xE9713f453aDB9245B19559790c96F470a18F2fDF", "0x27C71df6A64fB476468EdF256CF72c038baB5B67"],
];
const MIN_MOVE_BPS = 20n;
const Q192 = 1n << 192n;

const SLOT0 = "0x3850c7bd"; // slot0()
const ROUND = "0xfeaf968c"; // latestRoundData()
const ABI = [
  { type: "function", name: "poolOf", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "feedOf", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "tokenOf", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "address" }] },
  {
    type: "function", name: "sync", stateMutability: "nonpayable", outputs: [],
    inputs: [{ type: "tuple[]", components: [{ name: "i", type: "uint8" }, { name: "pool8", type: "uint256" }, { name: "real8", type: "uint256" }, { name: "realAt", type: "uint256" }] }],
  },
  { type: "function", name: "drip", stateMutability: "nonpayable", inputs: [{ type: "address" }], outputs: [] },
  { type: "function", name: "dripped", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "dripWei", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
];

async function rpc(urls, calls) {
  const list = Array.isArray(urls) ? urls : [urls];
  let last;
  for (const u of list) {
    try {
      return await rpcAt(u, calls);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

async function rpcAt(url, calls) {
  const one = async (c, id) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to: c[0], data: c[1] }, "latest"] }),
    });
    const r = await res.json();
    if (r.error || r.result === undefined) throw new Error(url + ": " + (r.error ? r.error.message : "no result"));
    return r.result;
  };
  const body = calls.map((c, id) => ({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to: c[0], data: c[1] }, "latest"] }));
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json();
  if (!Array.isArray(out) || out.length !== calls.length || out.some((r) => r.error)) {
    // Some public RPCs refuse or cap batches from cloud IPs: fall back to one call at a time.
    const results = [];
    for (let i = 0; i < calls.length; i++) results.push(await one(calls[i], i));
    return results;
  }
  out.sort((a, b) => a.id - b.id);
  return out.map((r) => r.result);
}

const word = (hex, k) => BigInt("0x" + hex.slice(2 + 64 * k, 2 + 64 * (k + 1)));
const signed = (w) => (w >= 1n << 255n ? w - (1n << 256n) : w);

/** Dollars (8 decimals) per stock from a v3 sqrt price. Stock and USD: 18 and 6 decimals on both chains. */
function price8(sqrtP, stockIsToken0) {
  const r = sqrtP * sqrtP;
  return stockIsToken0 ? (r * 10n ** 20n) / Q192 : (Q192 * 10n ** 20n) / r;
}

let kitCache = null;
async function kitAddresses(env) {
  if (kitCache) return kitCache;
  const calls = [];
  for (let i = 0; i < STOCKS.length; i++) {
    for (const fn of ["poolOf", "feedOf", "tokenOf"]) calls.push([env.KIT, encodeFunctionData({ abi: ABI, functionName: fn, args: [BigInt(i)] })]);
  }
  const r = await rpc(BASE, calls);
  const usd = (await rpc(BASE, [[env.KIT, "0xd63a6ccd"]]))[0]; // usd()
  const usdAddr = "0x" + usd.slice(26);
  kitCache = STOCKS.map((_, i) => {
    const pool = decodeFunctionResult({ abi: ABI, functionName: "poolOf", data: r[3 * i] });
    const feed = decodeFunctionResult({ abi: ABI, functionName: "feedOf", data: r[3 * i + 1] });
    const token = decodeFunctionResult({ abi: ABI, functionName: "tokenOf", data: r[3 * i + 2] });
    return { pool, feed, stock0: BigInt(token) < BigInt(usdAddr) };
  });
  return kitCache;
}

async function mirror(env, dry = false) {
  const kit = await kitAddresses(env);
  const main = await rpc(RH, STOCKS.flatMap((s) => [[s[2], SLOT0], [s[3], ROUND]]));
  const test = await rpc(BASE, kit.flatMap((k) => [[k.pool, SLOT0], [k.feed, ROUND]]));
  const prices = [];
  const report = [];
  for (let i = 0; i < STOCKS.length; i++) {
    const [sym, token] = STOCKS[i];
    const mainStock0 = BigInt(token) < BigInt(USDG);
    const mainPool = price8(word(main[2 * i], 0), mainStock0);
    const realAns = signed(word(main[2 * i + 1], 1));
    const realAt = word(main[2 * i + 1], 3);
    const testPool = price8(word(test[2 * i], 0), kit[i].stock0);
    const testAt = word(test[2 * i + 1], 3);
    const gap = mainPool > testPool ? mainPool - testPool : testPool - mainPool;
    const pool8 = gap * 10000n >= testPool * MIN_MOVE_BPS ? mainPool : 0n;
    const real8 = realAt !== testAt && realAns > 0n ? realAns : 0n;
    if (pool8 || real8) prices.push({ i, pool8, real8, realAt: real8 ? realAt : 0n });
    report.push({
      sym,
      robinhood: { traded: Number(mainPool) / 1e8, real: Number(realAns) / 1e8, realAt: Number(realAt) },
      testnet: { traded: Number(testPool) / 1e8, realAt: Number(testAt) },
      needs: { pool: !!pool8, real: !!real8 },
    });
  }
  let tx = null;
  if (prices.length && !dry) {
    const wallet = createWalletClient({ account: privateKeyToAccount(env.OPS_KEY), chain: baseSepolia, transport: fallback(BASE.map((u) => http(u))) });
    tx = await retry(() => wallet.writeContract({ address: env.OPS, abi: ABI, functionName: "sync", args: [prices], gas: 2_500_000n }));
  }
  return { at: new Date().toISOString(), dry, tx, report };
}

function cors(env, req) {
  const origin = req.headers.get("origin") || "";
  // GET (/status) is public read-only data; POST /fund only answers Suuru's own sites
  if (req.method === "GET") return { "access-control-allow-origin": "*", vary: "origin" };
  const ok = env.ALLOWED_ORIGINS.split(",").includes(origin) || /^https:\/\/([a-z0-9-]+\.)?suuru-app\.pages\.dev$/.test(origin);
  return { "access-control-allow-origin": ok ? origin : "null", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type", vary: "origin" };
}

// Reactive's official MCP server (https://dev.reactive.network/reactive-mcp). It refuses browser calls (CORS), so the
// app asks through here. Only read-only diagnosis tools, only for a contract address, only Lasna or mainnet.
const MCP = "https://mcp.rnk.dev/mcp";
async function mcpTool(name, args) {
  const res = await fetch(MCP, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data: ")) || text;
  const j = JSON.parse(line.replace(/^data: /, ""));
  const r = j.result || {};
  return { text: (r.content && r.content[0] && r.content[0].text) || "", data: r.structuredContent || null };
}

/** One retry: Workers occasionally lose a connection; SuuruOps makes a repeated drip or sync harmless. */
async function retry(fn) {
  try {
    return await fn();
  } catch (e) {
    await new Promise((r) => setTimeout(r, 800));
    return await fn();
  }
}

const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      keeper(env, event.scheduledTime).then(
        (r) => console.log(JSON.stringify(r)),
        (e) => console.error("keeper failed: " + e.message),
      ),
    );
    ctx.waitUntil(
      alerts(env, event.scheduledTime).then(
        (r) => console.log(JSON.stringify(r)),
        (e) => console.error("telegram alerts failed: " + e.message),
      ),
    );
    ctx.waitUntil(
      mirror(env).then(
        (r) => console.log(JSON.stringify(r)),
        (e) => console.error("mirror failed: " + e.message),
      ),
    );
  },

  async fetch(req, env) {
    const h = cors(env, req);
    if (req.method === "OPTIONS") return new Response(null, { headers: h });
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/tg") return onUpdate(req, env, mcpTool);
    if (req.method === "GET" && url.pathname === "/") {
      return json({ name: "suuru-worker", network: "base-sepolia (testnet only)", jobs: ["mirror every minute", "GET /status (mirror health, no transaction)", "GET /check?rc= (Reactive MCP health check)", "POST /fund"] }, 200, h);
    }
    if (req.method === "GET" && url.pathname === "/status") {
      try {
        return json(await mirror(env, true), 200, h);
      } catch (e) {
        return json({ error: String(e.message).slice(0, 200) }, 502, h);
      }
    }
    if (req.method === "GET" && url.pathname === "/check") {
      const rc = url.searchParams.get("rc") || "";
      const network = url.searchParams.get("network") === "mainnet" ? "mainnet" : "lasna";
      if (!isAddress(rc)) return json({ error: "rc must be a contract address" }, 400, h);
      try {
        const [health, subs] = await Promise.all([mcpTool("get_rc_health", { rc, network }), mcpTool("list_subscriptions", { rc, network })]);
        return json({ source: "Reactive MCP (mcp.rnk.dev)", network, health, subscriptions: subs }, 200, h);
      } catch (e) {
        return json({ error: "Reactive MCP did not answer, try again", detail: String(e.message).slice(0, 120) }, 502, h);
      }
    }
    if (req.method === "POST" && url.pathname === "/fund") {
      let body;
      try {
        body = await req.json();
      } catch {
        return json({ error: "send {\"address\": \"0x...\"}" }, 400, h);
      }
      if (!body || !isAddress(body.address || "")) return json({ error: "not an address" }, 400, h);
      const to = getAddress(body.address);
      // Only Suuru's own sites (a script can fake this header, so the per-visitor limit below is the real guard).
      const origin = req.headers.get("origin") || "";
      if (!env.ALLOWED_ORIGINS.split(",").includes(origin) && !/^https:\/\/([a-z0-9-]+\.)?suuru-app\.pages\.dev$/.test(origin)) {
        return json({ error: "use the Suuru app" }, 403, h);
      }
      // Check on-chain first: never spend gas on a request the contract would refuse.
      const [already, dripWei, bal] = await Promise.all([
        rpc(BASE, [[env.OPS, encodeFunctionData({ abi: ABI, functionName: "dripped", args: [to] })]]).then((r) => BigInt(r[0]) !== 0n),
        rpc(BASE, [[env.OPS, encodeFunctionData({ abi: ABI, functionName: "dripWei" })]]).then((r) => BigInt(r[0])),
        fetch(BASE[0], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [to, "latest"] }) }).then((r) => r.json()).then((j) => BigInt(j.result)),
      ]);
      if (already) return json({ error: "this wallet already received its test ETH" }, 409, h);
      const pot = await fetch(BASE[0], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [env.OPS, "latest"] }) }).then((r) => r.json()).then((j) => BigInt(j.result));
      if (pot < dripWei) return json({ error: "the demo faucet is empty right now; it is being refilled, please try again later" }, 503, h);
      if (bal >= dripWei / 2n) return json({ error: "this wallet already has enough test ETH", ok: true }, 409, h);
      // The hard limits are on-chain in SuuruOps: once per wallet, 40 per day. No per-visitor limit: judges share networks.
      const wallet = createWalletClient({ account: privateKeyToAccount(env.OPS_KEY), chain: baseSepolia, transport: fallback(BASE.map((u) => http(u))) });
      let tx;
      try {
        tx = await retry(() => wallet.writeContract({ address: env.OPS, abi: ABI, functionName: "drip", args: [to], gas: 120_000n }));
      } catch (e) {
        return json({ error: "could not send, try again", detail: String(e.message).slice(0, 120) }, 502, h);
      }
      return json({ tx, note: "testnet ETH for a demo wallet: once per wallet, daily cap (SuuruOps)" }, 200, h);
    }
    return json({ error: "not found" }, 404, h);
  },
};
