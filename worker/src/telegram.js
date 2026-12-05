// @SuuruAlertBot: tells you on Telegram what your Suuru vault and its watcher did. READ-ONLY: it holds no key and can
// move nothing; it reads public events on Robinhood Chain / Base Sepolia and Reactive Network.
//
// Storage: one KV key ("subs") holds every subscription, so each minute costs one KV read and a write only when a
// subscription changes. Events are found by time window (the minute before the cron's scheduled time), so there is no
// cursor to store; a missed cron run means a missed message, never a duplicate.
import { createPublicClient, http, fallback, parseAbi, isAddress, getAddress, formatUnits } from "viem";

const CHAINS = {
  base: {
    name: "Base Sepolia (testnet)",
    rpcs: ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org", "https://base-sepolia.drpc.org"],
    tx: "https://sepolia.basescan.org/tx/",
    reactive: { name: "Reactive Lasna", rpcs: ["https://lasna-rpc.rnk.dev"], tx: "https://lasna.reactscan.net/tx/", mcp: "lasna" },
  },
  robinhood: {
    name: "Robinhood Chain",
    rpcs: ["https://robinhood-rpc.publicnode.com", "https://robinhood.drpc.org", "https://rpc.mainnet.chain.robinhood.com"],
    tx: "https://robinhoodchain.blockscout.com/tx/",
    reactive: { name: "Reactive Network", rpcs: ["https://mainnet-rpc.rnk.dev"], tx: "https://reactscan.net/tx/", mcp: "mainnet" },
  },
};
const client = (rpcs) => createPublicClient({ transport: fallback(rpcs.map((u) => http(u, { timeout: 8000 }))) });

const VAULT_ABI = parseAbi([
  "function watcher() view returns (address)",
  "function owner() view returns (address)",
  "function usdDec() view returns (uint8)",
  "function paused() view returns (bool)",
  "function lastAlive() view returns (uint40)",
  "function values() view returns (uint256[])",
  "function holdings() view returns ((address token, address pool, address feed, address feed247, uint24 fee, uint16 target, uint8 dec, bool stock0)[])",
  "function chain() view returns (address router, address usd, address proxy, address faucet)",
]);
const ERC20 = parseAbi(["function symbol() view returns (string)"]);
const VAULT_EVENTS = parseAbi([
  "event Acted(uint8 indexed signal, uint8 indexed i, uint256 amountIn, uint256 amountOut, uint256 pool8, uint256 real8, uint8 market)",
  "event Skipped(uint8 indexed signal, uint8 indexed i, string why)",
  "event Rebalanced(uint8 indexed from, uint8 indexed to, uint256 amountIn, uint256 amountOut)",
  "event AgentFrozen(string why)",
  "event LowFuel()",
  "event Paused(bool on)",
  "event Withdrawn(address indexed token, uint256 amount)",
  "event WeekendReport(uint256 closedAt, uint256 reportedAt, uint256 valueIfHeld, uint256 valueNow, uint16 actions)",
]);
const WATCHER_EVENTS = parseAbi([
  "event Withheld(uint8 indexed signal, uint8 indexed i, string why)",
  "event GaveUp(bytes32 indexed payloadHash)",
]);
const SIGNAL = ["", "Stop-loss", "Squeeze sale", "Buy-back"];
const MARKET = ["market open", "after hours", "market closed"];
const SYSTEM = "0x8888888888888888888888888888888888888888";
const SYSTEM_ABI = parseAbi(["function reserves(address) view returns (uint256)"]);
const MAX_PER_CHAT = 5;
const MAX_VAULTS = 300;

// ------------------------------------------------------------------------------------------ helpers

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const usd = (v, dec) => "$" + Number(formatUnits(v, dec)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amt = (v, dec) => Number(formatUnits(v, dec)).toLocaleString("en-US", { maximumFractionDigits: 4 });
const p8 = (v) => "$" + (Number(v) / 1e8).toFixed(2);
const shortAddr = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const link = (url, text) => `<a href="${url}">${esc(text)}</a>`;

async function tg(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}
const say = (env, chat, text) => tg(env, "sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true });

async function secretFor(env) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("suuru-tg:" + env.TELEGRAM_TOKEN));
  return [...new Uint8Array(d)].slice(0, 24).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function load(env) {
  return (await env.SUURU_TG.get("subs", "json")) || { vaults: {}, webhook: "" };
}
const save = (env, s) => env.SUURU_TG.put("subs", JSON.stringify(s));

/** Find which chain a vault lives on and read what the bot needs to describe it. */
async function describe(vault) {
  for (const key of ["base", "robinhood"]) {
    const c = client(CHAINS[key].rpcs);
    try {
      const [watcher, hs, usdDec, ch] = await Promise.all([
        c.readContract({ address: vault, abi: VAULT_ABI, functionName: "watcher" }),
        c.readContract({ address: vault, abi: VAULT_ABI, functionName: "holdings" }),
        c.readContract({ address: vault, abi: VAULT_ABI, functionName: "usdDec" }),
        c.readContract({ address: vault, abi: VAULT_ABI, functionName: "chain" }),
      ]);
      const syms = await Promise.all(hs.map((h) => c.readContract({ address: h.token, abi: ERC20, functionName: "symbol" }).catch(() => "?")));
      const cash = await c.readContract({ address: ch[1], abi: ERC20, functionName: "symbol" }).catch(() => "USD");
      return { chain: key, watcher, syms, decs: hs.map((h) => Number(h.dec)), usdDec: Number(usdDec), cash, chats: [] };
    } catch {}
  }
  return null;
}

// ------------------------------------------------------------------------------------------ commands (webhook)

const HELP = [
  "<b>Suuru alerts</b> · read-only: this bot can never move your money.",
  "",
  "/watch <i>vault address</i> · get a message whenever Suuru acts, holds back, or needs attention",
  "/status · your vaults' value, holdings and last heartbeat",
  "/check · ask Reactive Network to health-check your watcher",
  "/list · what this chat watches",
  "/stop <i>vault</i> · stop watching (or /stop all)",
  "",
  "Your vault address is on your dashboard at suuru.iamalikex.tech/app, with a button that opens this bot ready to go.",
].join("\n");

export async function onUpdate(req, env, mcpTool) {
  if (req.headers.get("x-telegram-bot-api-secret-token") !== (await secretFor(env))) return new Response("no", { status: 401 });
  const u = await req.json().catch(() => null);
  const m = u && u.message;
  if (!m || !m.text) return new Response("ok");
  const chat = m.chat.id;
  const [cmdRaw, ...args] = m.text.trim().split(/\s+/);
  const cmd = cmdRaw.split("@")[0].toLowerCase();
  try {
    if (cmd === "/start" || cmd === "/watch") {
      if (args[0]) await watch(env, chat, args[0]);
      else await say(env, chat, HELP);
    } else if (cmd === "/stop") await stop(env, chat, args[0]);
    else if (cmd === "/list") await list(env, chat);
    else if (cmd === "/status") await status(env, chat);
    else if (cmd === "/check") await check(env, chat, mcpTool);
    else await say(env, chat, HELP);
  } catch (e) {
    await say(env, chat, "Something went wrong reading the chain. Please try again in a moment.");
    console.error("tg", e.message);
  }
  return new Response("ok");
}

async function watch(env, chat, raw) {
  if (!isAddress(raw)) return say(env, chat, "That is not an address. Send /watch followed by your vault address (it starts with 0x).");
  const vault = getAddress(raw);
  const s = await load(env);
  const mine = Object.values(s.vaults).filter((v) => v.chats.includes(chat)).length;
  let v = s.vaults[vault];
  if (v && v.chats.includes(chat)) return say(env, chat, `Already watching ${shortAddr(vault)}. /status shows it.`);
  if (mine >= MAX_PER_CHAT) return say(env, chat, `This chat already watches ${MAX_PER_CHAT} vaults. /stop one first.`);
  if (!v && Object.keys(s.vaults).length >= MAX_VAULTS) return say(env, chat, "The bot is full right now. Please try again later.");
  if (!v) {
    const d = await describe(vault);
    if (!d) return say(env, chat, "I could not find a Suuru vault at that address on Robinhood Chain or Base Sepolia.");
    v = s.vaults[vault] = d;
  }
  v.chats.push(chat);
  await save(env, s);
  const c = CHAINS[v.chain];
  await say(env, chat, [
    `👀 Watching vault <code>${vault}</code> on ${c.name}.`,
    `Holdings: ${v.syms.join(", ")} and ${v.cash} cash. Its watcher on ${c.reactive.name}: <code>${v.watcher}</code>.`,
    "",
    "You will hear about every action, every fake crash Suuru holds back, a frozen trading bot, low fuel and the weekend report. Usually within two minutes.",
    "This bot is read-only. /status for a snapshot.",
  ].join("\n"));
}

async function stop(env, chat, raw) {
  const s = await load(env);
  let n = 0;
  for (const [a, v] of Object.entries(s.vaults)) {
    if (!v.chats.includes(chat)) continue;
    if (raw && raw !== "all" && (!isAddress(raw) || getAddress(raw) !== a)) continue;
    v.chats = v.chats.filter((c) => c !== chat);
    if (!v.chats.length) delete s.vaults[a];
    n++;
  }
  if (!raw && n > 1) return say(env, chat, "This chat watches several vaults: send /stop <vault> or /stop all.");
  await save(env, s);
  return say(env, chat, n ? `Stopped watching ${n} vault${n > 1 ? "s" : ""}.` : "Nothing to stop. /list shows what this chat watches.");
}

async function list(env, chat) {
  const s = await load(env);
  const mine = Object.entries(s.vaults).filter(([, v]) => v.chats.includes(chat));
  if (!mine.length) return say(env, chat, "This chat watches no vault yet. Send /watch <vault address>.");
  return say(env, chat, mine.map(([a, v]) => `• <code>${a}</code> · ${CHAINS[v.chain].name} · ${v.syms.join(", ")}`).join("\n"));
}

async function status(env, chat) {
  const s = await load(env);
  const mine = Object.entries(s.vaults).filter(([, v]) => v.chats.includes(chat));
  if (!mine.length) return say(env, chat, "This chat watches no vault yet. Send /watch <vault address>.");
  const out = [];
  for (const [a, v] of mine) {
    const c = client(CHAINS[v.chain].rpcs);
    const [vals, alive, paused] = await Promise.all([
      c.readContract({ address: a, abi: VAULT_ABI, functionName: "values" }),
      c.readContract({ address: a, abi: VAULT_ABI, functionName: "lastAlive" }),
      c.readContract({ address: a, abi: VAULT_ABI, functionName: "paused" }),
    ]);
    const total = vals.reduce((x, y) => x + y, 0n);
    const parts = v.syms.map((sym, i) => `${sym} ${usd(vals[i], v.usdDec)}`).concat(`cash ${usd(vals[vals.length - 1], v.usdDec)}`);
    const mins = alive ? Math.round((Date.now() / 1000 - Number(alive)) / 60) : null;
    out.push(
      `<b>${usd(total, v.usdDec)}</b> · <code>${shortAddr(a)}</code> · ${CHAINS[v.chain].name}\n${parts.join(" · ")}\n` +
        `${paused ? "⏸ Paused. " : ""}Last heartbeat from your watcher: ${mins === null ? "not yet" : mins < 1 ? "just now" : `${mins} min ago`}`,
    );
  }
  return say(env, chat, out.join("\n\n"));
}

async function check(env, chat, mcpTool) {
  const s = await load(env);
  const mine = Object.entries(s.vaults).filter(([, v]) => v.chats.includes(chat));
  if (!mine.length) return say(env, chat, "This chat watches no vault yet. Send /watch <vault address>.");
  const out = [];
  for (const [a, v] of mine) {
    const r = await mcpTool("get_rc_health", { rc: v.watcher, network: CHAINS[v.chain].reactive.mcp }).catch(() => ({ text: "Reactive's diagnosis service did not answer, try again." }));
    out.push(`<b>Watcher of ${shortAddr(a)}</b> (${CHAINS[v.chain].reactive.name})\n${esc(r.text.split("\n").slice(0, 4).join("\n"))}`);
  }
  return say(env, chat, "Answer from Reactive Network's own diagnosis service (Reactive MCP):\n\n" + out.join("\n\n"));
}

// ------------------------------------------------------------------------------------------ alerts (every minute)

/** A block range that surely covers [from, to) seconds. Block times are not steady (Reactive makes blocks unevenly), so
 *  estimate from recent blocks, then step further back until the first block is truly at or before `from`. */
async function rangeFor(c, from, to, anchor) {
  const top = anchor ? await c.getBlock({ blockNumber: anchor }) : await c.getBlock();
  const near = await c.getBlock({ blockNumber: top.number > 50n ? top.number - 50n : 0n });
  const rate = Math.max(0.05, Number(top.timestamp - near.timestamp) / Number(top.number - near.number || 1n));
  let k = BigInt(Math.ceil((Number(top.timestamp) - from) / rate) + 5);
  for (let n = 0; n < 8; n++) {
    if (k >= top.number) { k = top.number; break; }
    const b = await c.getBlock({ blockNumber: top.number - k });
    if (Number(b.timestamp) <= from) break;
    k *= 2n;
  }
  return { fromBlock: top.number - k, toBlock: top.number };
}

async function inWindow(c, logs, from, to) {
  const ts = {};
  for (const n of [...new Set(logs.map((l) => l.blockNumber))]) ts[n] = Number((await c.getBlock({ blockNumber: n })).timestamp);
  return logs.filter((l) => ts[l.blockNumber] >= from && ts[l.blockNumber] < to);
}

function render(e, v, chain) {
  const a = e.args;
  const sym = (i) => (i === 255 ? v.cash : v.syms[i] ?? "?");
  const tx = link(CHAINS[chain].tx + e.transactionHash, "transaction");
  const rtx = link(CHAINS[chain].reactive.tx + e.transactionHash, "on Reactive");
  switch (e.eventName) {
    case "Acted": {
      const i = Number(a.i), s = Number(a.signal);
      const buy = s === 3;
      const what = buy
        ? `bought ${amt(a.amountOut, v.decs[i])} ${sym(i)} for ${usd(a.amountIn, v.usdDec)}`
        : `sold ${amt(a.amountIn, v.decs[i])} ${sym(i)} for ${usd(a.amountOut, v.usdDec)}`;
      const icon = s === 1 ? "🔴" : s === 2 ? "🟠" : "🟢";
      return `${icon} <b>${SIGNAL[s]} · ${sym(i)}</b>: ${what}.\nTraded ${p8(a.pool8)}, real ${p8(a.real8)}, ${MARKET[Number(a.market)] ?? ""}. ${tx}`;
    }
    case "Withheld":
      return `🟣 <b>Held back · ${sym(Number(a.i))}</b>: ${esc(a.why)}. Nothing was sold. ${rtx}`;
    case "Skipped":
      if (/paused|empty|signal|holding/.test(a.why)) return null;
      return `🟣 <b>Double-checked · ${sym(Number(a.i))}</b>: your vault re-read the price itself (${esc(a.why)}) and did nothing. ${tx}`;
    case "Rebalanced":
      return `⚖️ <b>Rebalanced</b> ${sym(Number(a.from))} → ${sym(Number(a.to))} to stay on your targets. ${tx}`;
    case "AgentFrozen":
      return `🧊 <b>Your trading bot was frozen</b> by your watcher: ${esc(a.why)}. Only you can allow it again. ${tx}`;
    case "LowFuel":
      return `⛽ <b>Your watcher's fuel is low.</b> Suuru tops it up automatically (about every 10 minutes on testnet); on mainnet the sponsor pot is limited, so you can also add REACT to the watcher yourself. ${tx}`;
    case "GaveUp":
      return `⚠️ <b>A delivery to your vault failed twice</b>; your watcher retried once with more gas and stopped. Check your vault on the dashboard. ${rtx}`;
    case "Paused":
      return a.on ? `⏸ <b>Suuru is paused</b> for this vault. ${tx}` : `▶️ <b>Suuru is running again</b> for this vault. ${tx}`;
    case "Withdrawn":
      return a.token === "0x0000000000000000000000000000000000000000" ? null : `↩️ <b>Withdrawn</b> to the owner's wallet. ${tx}`;
    case "WeekendReport": {
      const d = Number(a.valueNow) - Number(a.valueIfHeld);
      const sign = d >= 0 ? "+" : "−";
      return `📊 <b>Weekend report</b>: your vault ${usd(a.valueNow, v.usdDec)} vs. ${usd(a.valueIfHeld, v.usdDec)} if it had just held (${sign}${usd(BigInt(Math.abs(d)), v.usdDec)}), ${a.actions} action${Number(a.actions) === 1 ? "" : "s"} while the market was closed. ${tx}`;
    }
  }
  return null;
}

export async function alerts(env, scheduledMs) {
  if (!env.TELEGRAM_TOKEN || !env.SUURU_TG) return { telegram: "off" };
  const s = await load(env);
  const hook = `https://suuru-worker.hammedoye10.workers.dev/tg`;
  if (s.webhook !== hook) {
    await tg(env, "setWebhook", { url: hook, secret_token: await secretFor(env), allowed_updates: ["message"] });
    await tg(env, "setMyCommands", {
      commands: [
        { command: "watch", description: "Watch a vault: /watch 0x…" },
        { command: "status", description: "Value, holdings, last heartbeat" },
        { command: "check", description: "Ask Reactive to health-check your watcher" },
        { command: "list", description: "What this chat watches" },
        { command: "stop", description: "Stop watching" },
      ],
    });
    await tg(env, "setMyDescription", { description: "Read-only alerts for your Suuru vault: what it did, what it held back, and why. It can never move your money." });
    s.webhook = hook;
    await save(env, s);
  }
  const to = Math.floor(scheduledMs / 1000) - 30; // a little lag lets slow RPCs catch up
  const from = to - 60;
  let sent = 0;
  let dirty = false;
  for (const key of Object.keys(CHAINS)) {
    const vaults = Object.entries(s.vaults).filter(([, v]) => v.chain === key && v.chats.length);
    if (!vaults.length) continue;
    const c = client(CHAINS[key].rpcs);
    const rc = client(CHAINS[key].reactive.rpcs);
    const byVault = Object.fromEntries(vaults);
    const byWatcher = Object.fromEntries(vaults.map(([a, v]) => [v.watcher.toLowerCase(), a]));
    const found = [];
    try {
      const r = await rangeFor(c, from, to);
      const logs = await c.getLogs({ address: vaults.map(([a]) => a), events: VAULT_EVENTS, ...r });
      for (const l of await inWindow(c, logs, from, to)) found.push([getAddress(l.address), l]);
    } catch (e) {
      console.error("tg vault logs", key, e.message);
    }
    try {
      const r = await rangeFor(rc, from, to);
      const logs = await rc.getLogs({ address: vaults.map(([, v]) => v.watcher), events: WATCHER_EVENTS, ...r });
      for (const l of await inWindow(rc, logs, from, to)) found.push([byWatcher[l.address.toLowerCase()], l]);
    } catch (e) {
      console.error("tg watcher logs", key, e.message);
    }
    for (const [vault, l] of found) {
      const v = byVault[vault];
      const text = v && render(l, v, key);
      if (!text) continue;
      // The vault says "low" whenever its small ETH tank cannot pay a refuel; only tell the owner if the watcher really is low.
      if (l.eventName === "LowFuel") {
        const r = await rc.readContract({ address: SYSTEM, abi: SYSTEM_ABI, functionName: "reserves", args: [v.watcher] }).catch(() => 0n);
        if (r >= (key === "robinhood" ? 4_000_000_000_000_000_000n : 1_000_000_000_000_000_000n)) continue;
        // An empty vault (after "Withdraw everything") has nothing to protect and is not fuelled: no nagging. And at most one a day.
        const vals = await c.readContract({ address: vault, abi: VAULT_ABI, functionName: "values" }).catch(() => null);
        if (vals && vals.reduce((a, b) => a + b, 0n) < 1_000_000n) continue;
        if (Date.now() - (v.lowAt || 0) < 24 * 3600_000) continue;
        v.lowAt = Date.now();
        dirty = true;
      }
      for (const chat of v.chats) {
        await say(env, chat, `${text}\n<i>Vault ${shortAddr(vault)}</i>`);
        sent++;
      }
    }
  }
  if (dirty) await save(env, s);
  return { telegram: { vaults: Object.keys(s.vaults).length, sent } };
}
export const _test = { render, rangeFor, inWindow, describe, client, CHAINS, VAULT_EVENTS, WATCHER_EVENTS };
