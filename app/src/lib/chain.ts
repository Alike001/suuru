import { createPublicClient, fallback, http, parseAbiItem, type Address, type PublicClient } from "viem";
import { factoryAbi, kitAbi, tokenAbi, vaultAbi, watcherAbi, launcherAbi } from "@/abi";
import type { Network } from "@/config/networks";

const SYSTEM = "0x8888888888888888888888888888888888888888" as const;
const systemAbi = [
  { type: "function", name: "reserves", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

const clients = new Map<string, PublicClient>();
export function originClient(net: Network): PublicClient {
  const k = "o" + net.key;
  if (!clients.has(k)) {
    clients.set(k, createPublicClient({ chain: net.chain, transport: fallback(net.rpcs.map((u) => http(u))) }) as PublicClient);
  }
  return clients.get(k)!;
}
export function reactiveClient(net: Network): PublicClient {
  const k = "r" + net.reactive.id;
  if (!clients.has(k)) clients.set(k, createPublicClient({ chain: net.reactive, transport: http() }) as PublicClient);
  return clients.get(k)!;
}

export const explorer = {
  tx: (net: Network, h: string) => `${net.chain.blockExplorers!.default.url}/tx/${h}`,
  addr: (net: Network, a: string) => `${net.chain.blockExplorers!.default.url}/address/${a}`,
  rtx: (net: Network, h: string) => `${net.reactive.blockExplorers!.default.url}/tx/${h}`,
  raddr: (net: Network, a: string) => `${net.reactive.blockExplorers!.default.url}/address/${a}`,
};

export type Holding = {
  token: Address;
  pool: Address;
  feed: Address;
  feed247: Address;
  fee: number;
  target: number;
  dec: number;
  stock0: boolean;
  symbol: string;
  pool8: bigint;
  real8: bigint;
  realAt: bigint;
  alt8: bigint;
  value: bigint; // USD token units
  balance: bigint;
  /** Sold by a stop-loss: Suuru does not buy it back until the owner re-arms it. (false on vaults of earlier versions) */
  stopped: boolean;
};

export type VaultState = {
  address: Address;
  owner: Address;
  watcher: Address;
  holdings: Holding[];
  cash: bigint;
  total: bigint;
  market: number;
  lastAlive: number;
  paused: boolean;
  agent: Address;
  agentFrozen: boolean;
  rules: {
    driftBps: number; stopOpenBps: number; stopClosedBps: number; patience: number; squeezeBps: number;
    squeezeSellBps: number; buyBack: boolean; slippageBps: number; perActionCap: bigint; perDayCap: bigint; cooldown: number;
  };
  window: { closedAt: number; reopenSeenAt: number; actions: number; open: boolean };
};

export async function vaultOf(net: Network, owner: Address): Promise<Address | null> {
  if (!net.factory) return null;
  const v = await originClient(net).readContract({ address: net.factory, abi: factoryAbi, functionName: "vaultOf", args: [owner] });
  return v === "0x0000000000000000000000000000000000000000" ? null : v;
}

/** The owner's vault in the current version, or else in an earlier one (`legacy: true`). */
export async function findVault(net: Network, owner: Address, skipLegacy = false): Promise<{ vault: Address; legacy: boolean } | null> {
  const v = await vaultOf(net, owner);
  if (v) return { vault: v, legacy: false };
  if (skipLegacy) return null;
  for (const f of net.legacy ?? []) {
    try {
      const o = await originClient(net).readContract({ address: f, abi: factoryAbi, functionName: "vaultOf", args: [owner] });
      if (o !== "0x0000000000000000000000000000000000000000") return { vault: o, legacy: true };
    } catch {}
  }
  return null;
}

export async function readVault(net: Network, address: Address): Promise<VaultState> {
  const c = originClient(net);
  const base = { address, abi: vaultAbi } as const;
  const [owner, watcher, hs, values, market, lastAlive, paused, agent, agentFrozen, rules, win] = await Promise.all([
    c.readContract({ ...base, functionName: "owner" }),
    c.readContract({ ...base, functionName: "watcher" }),
    c.readContract({ ...base, functionName: "holdings" }),
    c.readContract({ ...base, functionName: "values" }),
    c.readContract({ ...base, functionName: "market" }),
    c.readContract({ ...base, functionName: "lastAlive" }),
    c.readContract({ ...base, functionName: "paused" }),
    c.readContract({ ...base, functionName: "agent" }),
    c.readContract({ ...base, functionName: "agentFrozen" }),
    c.readContract({ ...base, functionName: "rules" }),
    c.readContract({ ...base, functionName: "window" }),
  ]);
  const holdings: Holding[] = await Promise.all(
    hs.map(async (h, i) => {
      const [p, symbol, balance, stopped] = await Promise.all([
        c.readContract({ ...base, functionName: "prices", args: [BigInt(i)] }),
        c.readContract({ address: h.token, abi: tokenAbi, functionName: "symbol" }).catch(() => "?"),
        c.readContract({ address: h.token, abi: tokenAbi, functionName: "balanceOf", args: [address] }),
        c.readContract({ ...base, functionName: "stopped", args: [BigInt(i)] }).catch(() => false),
      ]);
      return {
        ...h,
        fee: Number(h.fee),
        target: Number(h.target),
        dec: Number(h.dec),
        symbol: String(symbol),
        pool8: p[0],
        real8: p[1],
        realAt: p[2],
        alt8: p[3],
        value: values[i],
        balance,
        stopped,
      };
    }),
  );
  const cash = values[values.length - 1];
  const total = values.reduce((a, b) => a + b, 0n);
  const w = win as readonly [number, number, number, boolean, bigint];
  return {
    address,
    owner,
    watcher,
    holdings,
    cash,
    total,
    market: Number(market),
    lastAlive: Number(lastAlive),
    paused,
    agent,
    agentFrozen,
    rules: {
      ...rules,
      driftBps: Number(rules.driftBps),
      stopOpenBps: Number(rules.stopOpenBps),
      stopClosedBps: Number(rules.stopClosedBps),
      patience: Number(rules.patience),
      squeezeBps: Number(rules.squeezeBps),
      squeezeSellBps: Number(rules.squeezeSellBps),
      slippageBps: Number(rules.slippageBps),
      cooldown: Number(rules.cooldown),
    },
    window: { closedAt: Number(w[0]), reopenSeenAt: Number(w[1]), actions: Number(w[2]), open: w[3] },
  };
}

export type WatcherState = { exists: boolean; reactions: bigint; callbacks: bigint; reserves: bigint; launcher: Address | null };

export async function readWatcher(net: Network, watcher: Address): Promise<WatcherState> {
  const c = reactiveClient(net);
  const code = await c.getCode({ address: watcher });
  if (!code || code === "0x") return { exists: false, reactions: 0n, callbacks: 0n, reserves: 0n, launcher: null };
  const [reactions, callbacks, reserves, launcher] = await Promise.all([
    c.readContract({ address: watcher, abi: watcherAbi, functionName: "reactions" }),
    c.readContract({ address: watcher, abi: watcherAbi, functionName: "callbacks" }),
    c.readContract({ address: SYSTEM, abi: systemAbi, functionName: "reserves", args: [watcher] }),
    c.readContract({ address: watcher, abi: watcherAbi, functionName: "launcher" }),
  ]);
  return { exists: true, reactions, callbacks, reserves, launcher };
}

export async function readLauncher(net: Network) {
  if (!net.launcher) return null;
  const c = reactiveClient(net);
  const [launched, pot, birth, topUp] = await Promise.all([
    c.readContract({ address: net.launcher, abi: launcherAbi, functionName: "launched" }),
    c.getBalance({ address: net.launcher }),
    c.readContract({ address: net.launcher, abi: launcherAbi, functionName: "birthFuel" }),
    c.readContract({ address: net.launcher, abi: launcherAbi, functionName: "topUpFuel" }),
  ]);
  return { launched, pot, birth, topUp };
}

export async function kitStocks(net: Network, kit: Address) {
  const c = originClient(net);
  const n = Number(await c.readContract({ address: kit, abi: kitAbi, functionName: "count" }));
  return Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const [token, pool, feed] = await Promise.all([
        c.readContract({ address: kit, abi: kitAbi, functionName: "tokenOf", args: [BigInt(i)] }),
        c.readContract({ address: kit, abi: kitAbi, functionName: "poolOf", args: [BigInt(i)] }),
        c.readContract({ address: kit, abi: kitAbi, functionName: "feedOf", args: [BigInt(i)] }),
      ]);
      const symbol = await c.readContract({ address: token, abi: tokenAbi, functionName: "symbol" });
      return { i, token, pool, feed, symbol };
    }),
  );
}

// ------------------------------------------------------------------------------------------ the action trail

const ACTED = parseAbiItem("event Acted(uint8 indexed signal, uint8 indexed i, uint256 amountIn, uint256 amountOut, uint256 pool8, uint256 real8, uint8 market)");
const SKIPPED = parseAbiItem("event Skipped(uint8 indexed signal, uint8 indexed i, string why)");
const REBALANCED = parseAbiItem("event Rebalanced(uint8 indexed from, uint8 indexed to, uint256 amountIn, uint256 amountOut)");
const REPORT = parseAbiItem("event WeekendReport(uint256 closedAt, uint256 reportedAt, uint256 valueIfHeld, uint256 valueNow, uint16 actions)");
const WITHDRAWN = parseAbiItem("event Withdrawn(address indexed token, uint256 amount)");
const ALIVE = parseAbiItem("event Alive(uint256 at, uint8 market)");
const SWAP = parseAbiItem("event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)");
const DECIDED = parseAbiItem("event Decided(uint8 indexed signal, uint8 indexed i, uint256 pool8, uint256 real8, uint8 market)");
const WITHHELD = parseAbiItem("event Withheld(uint8 indexed signal, uint8 indexed i, string why)");

export const SIGNALS = ["", "Stop-loss", "Squeeze sale", "Buy-back"];
export const MARKETS = ["open", "after hours", "closed"];

export type TrailStep = { label: string; detail: string; chain: "origin" | "reactive"; tx?: string; block?: bigint; at?: number };
export type Trail = { kind: "acted" | "skipped" | "rebalanced" | "withheld" | "report" | "moved"; title: string; steps: TrailStep[]; seconds?: number; at: number; good?: boolean };

async function logsBack(c: PublicClient, address: Address | Address[], events: readonly unknown[], blocks: bigint, step = 1999n) {
  const head = await c.getBlockNumber();
  const out: Awaited<ReturnType<PublicClient["getLogs"]>> = [];
  for (let to = head; to > head - blocks && to > 0n; to -= step + 1n) {
    const from = to - step > 0n ? to - step : 0n;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const got = await c.getLogs({ address, events: events as any, fromBlock: from, toBlock: to });
    out.push(...got);
  }
  return out.sort((a, b) => Number((a.blockNumber ?? 0n) - (b.blockNumber ?? 0n)));
}

/** Builds the 3-step trails (trade seen -> Reactive decided -> vault acted) for a vault, newest first. */
export async function readTrail(net: Network, v: VaultState, blocks = 20_000n): Promise<Trail[]> {
  const o = originClient(net);
  const r = reactiveClient(net);
  const pools = v.holdings.map((h) => h.pool);
  const [vlogs, slogs, wlogs] = await Promise.all([
    logsBack(o, v.address, [ACTED, SKIPPED, REBALANCED, REPORT, WITHDRAWN], blocks),
    logsBack(o, pools, [SWAP], blocks),
    logsBack(r, v.watcher, [DECIDED, WITHHELD], 20_000n, 4999n).catch(() => []),
  ]);
  const blockTime = new Map<bigint, number>();
  const timeOf = async (c: PublicClient, b: bigint) => {
    const k = b * 10n + (c === o ? 0n : 1n);
    if (!blockTime.has(k)) blockTime.set(k, Number((await c.getBlock({ blockNumber: b })).timestamp));
    return blockTime.get(k)!;
  };
  const trails: Trail[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const L = (x: any) => x as { eventName: string; args: any; blockNumber: bigint; transactionHash: string; address: Address };
  for (const raw of vlogs) {
    const l = L(raw);
    const at = await timeOf(o, l.blockNumber);
    if (l.eventName === "Withdrawn") {
      const tok = String(l.args.token).toLowerCase();
      const h = v.holdings.find((x) => x.token.toLowerCase() === tok);
      const sym = h ? h.symbol : tok === "0x0000000000000000000000000000000000000000" ? "ETH" : net.usdSymbol;
      const dec = h ? h.dec : sym === "ETH" ? 18 : 6;
      trails.push({
        kind: "moved",
        title: `You moved ${sym} to your wallet`,
        at,
        steps: [{ label: "Withdrawn by you", detail: `${(Number(l.args.amount) / 10 ** dec).toFixed(dec === 6 ? 2 : 4)} ${sym} left the vault for your wallet`, chain: "origin", tx: l.transactionHash, block: l.blockNumber, at }],
      });
      continue;
    }
    if (l.eventName === "WeekendReport") {
      const a = l.args;
      const diff = Number(a.valueNow - a.valueIfHeld) / 1e6;
      trails.push({
        kind: "report",
        title: `Weekend report: ${diff >= 0 ? "+" : ""}$${diff.toFixed(2)} vs. simply holding`,
        at,
        good: diff >= 0,
        steps: [{ label: "Report", detail: `${a.actions} action(s) while the market was closed`, chain: "origin", tx: l.transactionHash, block: l.blockNumber, at }],
      });
      continue;
    }
    if (l.eventName === "Rebalanced") {
      const a = l.args;
      const from = a.from === 255 ? net.usdSymbol : v.holdings[a.from]?.symbol;
      const to = a.to === 255 ? net.usdSymbol : v.holdings[a.to]?.symbol;
      trails.push({
        kind: "rebalanced",
        title: `Rebalanced ${from} → ${to}`,
        at,
        steps: [
          { label: "Timer", detail: "Reactive's ~17-minute timer reached your vault", chain: "reactive" },
          { label: "Vault acted", detail: `moved ${from} into ${to} to stay on target`, chain: "origin", tx: l.transactionHash, block: l.blockNumber, at },
        ],
      });
      continue;
    }
    const sig = Number(l.args.signal);
    const i = Number(l.args.i);
    const h = v.holdings[i];
    // the trade that triggered it: the last swap in this pool strictly before the vault acted, not the vault's own swap
    const swap = [...slogs].reverse().map(L).find((s) => s.address.toLowerCase() === h?.pool.toLowerCase() && s.blockNumber < l.blockNumber && s.transactionHash !== l.transactionHash);
    const swapAt = swap ? await timeOf(o, swap.blockNumber) : undefined;
    const decided = [...wlogs].reverse().map(L).find((d) => d.eventName === "Decided" && Number(d.args.signal) === sig && Number(d.args.i) === i);
    const decidedAt = decided ? await timeOf(r, decided.blockNumber) : undefined;
    const steps: TrailStep[] = [];
    if (swap) steps.push({ label: "Trade seen", detail: `${h.symbol} traded on ${net.chain.name}`, chain: "origin", tx: swap.transactionHash, block: swap.blockNumber, at: swapAt });
    if (decided)
      steps.push({
        label: "Reactive decided",
        detail: `${SIGNALS[sig]}: ${h.symbol} at $${(Number(decided.args.pool8) / 1e8).toFixed(2)} vs real $${(Number(decided.args.real8) / 1e8).toFixed(2)}, market ${MARKETS[Number(decided.args.market)] ?? "?"}`,
        chain: "reactive",
        tx: decided.transactionHash,
        block: decided.blockNumber,
        at: decidedAt,
      });
    if (l.eventName === "Acted") {
      const a = l.args;
      const isBuy = sig === 3;
      const amt = isBuy ? `bought ${(Number(a.amountOut) / 10 ** h.dec).toFixed(4)} ${h.symbol} for $${(Number(a.amountIn) / 1e6).toFixed(2)}` : `sold ${(Number(a.amountIn) / 10 ** h.dec).toFixed(4)} ${h.symbol} for $${(Number(a.amountOut) / 1e6).toFixed(2)}`;
      steps.push({ label: "Vault acted", detail: amt, chain: "origin", tx: l.transactionHash, block: l.blockNumber, at });
      trails.push({
        kind: "acted",
        title: `${SIGNALS[sig]} · ${h.symbol}`,
        at,
        seconds: swap ? Number(l.blockNumber - swap.blockNumber) * 0.2 : undefined,
        steps,
      });
    } else {
      steps.push({ label: "Vault checked again", detail: `and held off: ${l.args.why}`, chain: "origin", tx: l.transactionHash, block: l.blockNumber, at });
      trails.push({ kind: "skipped", title: `${SIGNALS[sig] || "Signal"} refused by the vault · ${h?.symbol ?? ""}`, at, steps });
    }
  }
  for (const raw of wlogs) {
    const l = L(raw);
    if (l.eventName !== "Withheld") continue;
    const h = v.holdings[Number(l.args.i)];
    const at = await timeOf(r, l.blockNumber);
    trails.push({
      kind: "withheld",
      title: `${SIGNALS[Number(l.args.signal)]} withheld · ${h?.symbol ?? ""}`,
      at,
      steps: [{ label: "Reactive held back", detail: l.args.why, chain: "reactive", tx: l.transactionHash, block: l.blockNumber, at }],
    });
  }
  return trails.sort((a, b) => b.at - a.at);
}

export async function readHeartbeats(net: Network, vault: Address) {
  const logs = await logsBack(originClient(net), vault, [ALIVE], 432_000n, 49_999n).catch(() => []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return logs.map((l: any) => Number(l.args.at));
}

/** The factory's stock list (token addresses in the order of SYMBOLS). Works on testnet and mainnet. */
export async function catalogTokens(net: Network) {
  const cat = await originClient(net).readContract({ address: net.factory!, abi: factoryAbi, functionName: "catalog" });
  return cat.map((h, i) => ({ i, token: h.token, pool: h.pool, feed: h.feed }));
}

// ---- delivery fuel: the vault's own ETH at the callback proxy, which pays every delivery from Reactive to the vault
const PROXY = "0x476F44b11F5C942c58f4c8E3d0300E5710743585" as const;
const proxyAbi = [
  { type: "function", name: "reserves", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "debts", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "depositTo", stateMutability: "payable", inputs: [{ type: "address" }], outputs: [] },
] as const;
export const proxyDepositAbi = proxyAbi;
export const CALLBACK_PROXY = PROXY;

export type DeliveryFuel = { reserves: bigint; debt: bigint; costPerDelivery: bigint };

/** One delivery costs ~277k gas (measured on Robinhood Chain). */
export async function readDeliveryFuel(net: Network, vault: Address): Promise<DeliveryFuel> {
  const c = originClient(net);
  const [reserves, debt, gasPrice] = await Promise.all([
    c.readContract({ address: PROXY, abi: proxyAbi, functionName: "reserves", args: [vault] }),
    c.readContract({ address: PROXY, abi: proxyAbi, functionName: "debts", args: [vault] }),
    c.getGasPrice(),
  ]);
  return { reserves, debt, costPerDelivery: gasPrice * 277_000n };
}
