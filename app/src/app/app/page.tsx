"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatEther, isAddress, type Address, type WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { useAccount, useSwitchChain, useWalletClient } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import { useNetwork } from "@/components/network";
import { useMood } from "@/components/mood";
import { Button, Card, Pill, Skeleton, ago, short, usd } from "@/components/ui";
import { FuelGauge, TrailCard, TruthMeter } from "@/components/signature";
import { NAMES, SYMBOLS, type Network } from "@/config/networks";
import { explorer, kitStocks, originClient, readTrail, readVault, readWatcher, vaultOf, type Trail, type VaultState, type WatcherState } from "@/lib/chain";
import {
  claimKit, demoBegin, demoFinish, demoKey, demoWallet, deposit, forgetDemo, fundDemo, moveSandbox, sandboxOf, setAgent, setPaused, startVault, withdrawAll,
} from "@/lib/actions";
import { tokenAbi } from "@/abi";

// ------------------------------------------------------------------------------------------ who is acting

function useActor(net: Network): { address: Address | null; wallet: WalletClient | null; ready: boolean; needsConnect: boolean; wrongChain: boolean } {
  const { address, isConnected, chainId } = useAccount();
  const { data: wc } = useWalletClient();
  const [demo, setDemo] = useState<Address | null>(null);
  useEffect(() => {
    const read = () => {
      const k = demoKey();
      setDemo(k ? privateKeyToAccount(k).address : null);
    };
    read();
    window.addEventListener("suuru-demo", read);
    return () => window.removeEventListener("suuru-demo", read);
  }, [net.key]);
  if (net.key === "demo") return { address: demo, wallet: demo ? demoWallet(net) : null, ready: true, needsConnect: false, wrongChain: false };
  return {
    address: isConnected && address ? address : null,
    wallet: (wc as WalletClient) ?? null,
    ready: true,
    needsConnect: !isConnected,
    wrongChain: isConnected && chainId !== net.chain.id,
  };
}

// ------------------------------------------------------------------------------------------ page

export default function AppPage() {
  const { net } = useNetwork();
  const { open } = useAppKit();
  const { switchChain } = useSwitchChain();
  const actor = useActor(net);
  const [vault, setVault] = useState<Address | null | undefined>(undefined);
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    setVault(undefined);
    if (!actor.address || !net.live) return setVault(null);
    vaultOf(net, actor.address).then(setVault).catch(() => setVault(null));
  }, [net, actor.address, nonce]);

  if (!net.live) return <MainnetSoon />;
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      {net.playMoney && (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
          <Pill tone="gap">{net.key === "demo" ? "Demo · play money" : "Testnet · play money"}</Pill>
          <span>{net.blurb}</span>
        </div>
      )}
      {net.key === "testnet" && actor.needsConnect && (
        <Card className="p-8 text-center">
          <h2 className="serif text-[32px]">Connect a wallet for testnet</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-2">Base Sepolia, test stocks that follow real Robinhood prices. Or switch to Demo above to try without a wallet.</p>
          <Button className="mt-5" onClick={() => open()}>Connect wallet</Button>
        </Card>
      )}
      {net.key === "testnet" && actor.wrongChain && (
        <Card className="mb-4 flex items-center justify-between p-4">
          <span>Your wallet is on another network.</span>
          <Button variant="quiet" onClick={() => switchChain({ chainId: net.chain.id })}>Switch to {net.chain.name}</Button>
        </Card>
      )}
      {vault === undefined && actor.address && <Skeleton className="h-64" />}
      {vault === null && (net.key === "demo" ? <DemoOnboarding onDone={refresh} /> : actor.address && <TestnetOnboarding actor={actor} onDone={refresh} />)}
      {vault && actor.address && <Dashboard net={net} vaultAddr={vault} actor={actor} />}
    </main>
  );
}

function MainnetSoon() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <Pill tone="accent">Mainnet · Robinhood Chain + Reactive Network</Pill>
      <h1 className="serif mt-4 text-[44px] leading-tight">Ready, waiting for its first deployment</h1>
      <p className="mt-4 text-ink-2">
        The same contracts run on mainnet: the vault buys and sells real NVDA, TSLA and SPY stock tokens through their real Uniswap
        pools (proven on a copy of Robinhood Chain mainnet), and the watcher runs on Reactive Network with sponsored fuel, so you never
        need REACT. The mainnet launcher and factory go live with the first funded deployment.
      </p>
      <ul className="mt-6 space-y-2 text-[15px] text-ink-2">
        <li>· Stocks: NVDA, AAPL, TSLA, SPY, GME (Robinhood token list), priced by Chainlink&apos;s Robinhood feeds</li>
        <li>· Dollars: USDG · Swaps: Uniswap v3 on Robinhood Chain</li>
        <li>· Until then, switch to Demo or Testnet above: they run the exact same code.</li>
      </ul>
    </main>
  );
}

// ------------------------------------------------------------------------------------------ onboarding

function Steps({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="mt-6 grid gap-2 md:grid-cols-5">
      {steps.map((s, i) => (
        <li key={s} className={`rounded-[8px] border px-3 py-2.5 text-[13px] ${i < at ? "border-truth/40 text-truth" : i === at ? "border-accent text-ink" : "border-border text-ink-3"}`}>
          <span className="num mr-1.5">{i < at ? "✓" : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

function DemoOnboarding({ onDone }: { onDone: () => void }) {
  const { net } = useNetwork();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [log, setLog] = useState<{ text: string; tx?: string; reactive?: boolean }[]>([]);
  const add = (text: string, tx?: string, reactive?: boolean) => setLog((l) => [...l, { text, tx, reactive }]);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const k = demoKey(true)!;
      const me = privateKeyToAccount(k).address;
      if (step <= 0) {
        add(`Demo wallet created in this browser: ${short(me)}`);
        setStep(1);
      }
      const c = originClient(net);
      if ((await c.getBalance({ address: me })) === 0n) {
        const tx = await fundDemo(net, me);
        add("Test ETH received from the Suuru worker", tx);
      }
      setStep(2);
      const w = demoWallet(net)!;
      if (!(await sandboxOf(net, me))) {
        const tx = await demoBegin(net, w);
        add("Your sandbox: your own NVDA, at today's real price", tx);
      }
      setStep(3);
      if (!(await vaultOf(net, me))) {
        const tx = await demoFinish(net, w);
        add("Your GME, $1,000 of play money and your Suuru vault", tx);
      }
      setStep(4);
      const v = (await vaultOf(net, me))!;
      const st = await readVault(net, v);
      for (let i = 0; i < 40; i++) {
        const ws = await readWatcher(net, st.watcher);
        if (ws.exists) {
          add(`Reactive Network created your own watcher: ${short(st.watcher)}`, undefined, true);
          break;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      setStep(5);
      setTimeout(onDone, 900);
    } catch (e) {
      setErr(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6 md:p-8">
      <h1 className="serif text-[40px] leading-tight">Try Suuru in about a minute</h1>
      <p className="mt-2 max-w-2xl text-ink-2">
        We make you a demo wallet in this browser, give it test ETH, and build your own sandbox: stocks that start at today&apos;s
        real prices, $1,000 of play money in a real Suuru vault, and your own watcher on Reactive Network. Then you can crash or
        squeeze your stocks and watch Suuru react.
      </p>
      <Steps steps={["Demo wallet", "Test ETH", "Your sandbox", "Your vault", "Your watcher on Reactive"]} at={step} />
      <div className="mt-6 flex items-center gap-3">
        <Button onClick={run} busy={busy}>{step === 0 ? "Start the demo" : "Continue"}</Button>
        {err && <span className="text-[14px] text-loss">{err}</span>}
      </div>
      {log.length > 0 && (
        <ul className="mt-6 space-y-1.5 text-[14px]">
          {log.map((l, i) => (
            <li key={i} className="land flex gap-2">
              <span className={l.reactive ? "text-reactive" : "text-truth"}>✓</span>
              <span>{l.text}</span>
              {l.tx && (
                <a className="num text-ink-3 underline decoration-dotted" href={explorer.tx(net, l.tx)} target="_blank" rel="noreferrer">
                  {short(l.tx)}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TestnetOnboarding({ actor, onDone }: { actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const { net } = useNetwork();
  const [picks, setPicks] = useState<number[]>([0, 2, 4]);
  const [weights, setWeights] = useState<Record<number, number>>({ 0: 40, 1: 20, 2: 30, 3: 20, 4: 10 });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const total = picks.reduce((a, i) => a + (weights[i] || 0), 0);
  const go = async (what: string, f: () => Promise<unknown>) => {
    setBusy(what);
    setErr(null);
    try {
      await f();
    } catch (e) {
      setErr(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(null);
    }
  };
  const start = () =>
    go("start", async () => {
      const w = actor.wallet!;
      await startVault(net, w, picks, picks.map((i) => (weights[i] || 0) * 100), 1_000_000_000_000_000n, 2_000_000_000_000_000n);
      const v = (await vaultOf(net, actor.address!))!;
      const stocks = await kitStocks(net, net.kit!);
      const c = originClient(net);
      for (const t of [...picks.map((i) => stocks[i].token), net.usd!]) {
        const bal = await c.readContract({ address: t, abi: tokenAbi, functionName: "balanceOf", args: [actor.address!] });
        if (bal > 0n) await deposit(net, w, t, v, bal);
      }
      onDone();
    });
  return (
    <Card className="p-6 md:p-8">
      <h1 className="serif text-[40px] leading-tight">Start Suuru on testnet</h1>
      <p className="mt-2 text-ink-2">Test stocks follow real Robinhood prices every minute. Your watcher&apos;s fuel on Reactive is sponsored.</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button variant="quiet" busy={busy === "claim"} onClick={() => go("claim", () => claimKit(net, actor.wallet!))}>
          1 · Get a test kit ($1,000 + $100 of each stock)
        </Button>
      </div>
      <div className="mt-6 font-medium">2 · Your basket (the rest stays cash)</div>
      <div className="mt-3 grid gap-2 md:grid-cols-5">
        {SYMBOLS.map((s, i) => (
          <label key={s} className={`rounded-[8px] border p-3 ${picks.includes(i) ? "border-accent" : "border-border"}`}>
            <div className="flex items-center justify-between">
              <span className="font-medium">{s}</span>
              <input type="checkbox" checked={picks.includes(i)} onChange={(e) => setPicks((p) => (e.target.checked ? [...p, i].sort() : p.filter((x) => x !== i)))} />
            </div>
            <div className="text-[12px] text-ink-3">{NAMES[s]}</div>
            {picks.includes(i) && (
              <div className="mt-2 flex items-center gap-1 text-[13px]">
                <input type="number" min={0} max={100} value={weights[i]} onChange={(e) => setWeights((w) => ({ ...w, [i]: Number(e.target.value) }))} className="num w-14 rounded-[6px] border border-border bg-raised px-2 py-1" />%
              </div>
            )}
          </label>
        ))}
      </div>
      <div className={`mt-2 text-[13px] ${total > 100 ? "text-loss" : "text-ink-3"}`}>
        {total}% in stocks, {Math.max(0, 100 - total)}% cash. Rules: the defaults (stop-loss 8% open / 15% + 30 min closed, squeeze +20% sells 25%).
      </div>
      <Button className="mt-5" busy={busy === "start"} disabled={!picks.length || total > 100 || !actor.wallet} onClick={start}>
        3 · Start Suuru and move my kit into the vault
      </Button>
      {err && <div className="mt-3 text-[14px] text-loss">{err}</div>}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ dashboard

function Dashboard({ net, vaultAddr, actor }: { net: Network; vaultAddr: Address; actor: ReturnType<typeof useActor> }) {
  const { market } = useMood();
  const [v, setV] = useState<VaultState | null>(null);
  const [w, setW] = useState<WatcherState | null>(null);
  const [trail, setTrail] = useState<Trail[] | null>(null);
  const [sandbox, setSandbox] = useState<Address | null>(null);
  const seen = useRef<Set<number>>(new Set());
  const [fresh, setFresh] = useState<Set<number>>(new Set());

  const load = useCallback(async () => {
    const st = await readVault(net, vaultAddr);
    setV(st);
    readWatcher(net, st.watcher).then(setW).catch(() => {});
    readTrail(net, st)
      .then((t) => {
        const nf = new Set<number>();
        t.forEach((x) => {
          if (seen.current.size && !seen.current.has(x.at)) nf.add(x.at);
          seen.current.add(x.at);
        });
        setFresh(nf);
        setTrail(t);
      })
      .catch(() => setTrail((x) => x ?? []));
  }, [net, vaultAddr]);

  useEffect(() => {
    load();
    const id = setInterval(load, 6000);
    if (net.key === "demo" && actor.address) sandboxOf(net, actor.address).then(setSandbox);
    return () => clearInterval(id);
  }, [load, net, actor.address]);

  if (!v) return <Skeleton className="h-96" />;
  const closed = market === "CLOSED";
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5">
        <Card className="p-6">
          <div className="text-[13px] text-ink-3">Your vault · {short(v.address)}</div>
          <div className="serif mt-1 text-[56px] leading-none num">{usd(v.total)}</div>
          <div className="mt-2 text-[14px] text-ink-2">
            {usd(v.cash)} cash · {v.holdings.length} stocks · {v.paused ? "paused" : "Suuru is watching"}
          </div>
          <div className="mt-4 divide-y divide-hairline">
            {v.holdings.map((h) => (
              <div key={h.token}>
                <TruthMeter symbol={h.symbol} name={`${(Number(h.balance) / 10 ** h.dec).toFixed(4)} held · ${usd(h.value)} · target ${h.target / 100}%`} traded={Number(h.pool8) / 1e8} real={Number(h.real8) / 1e8} realAt={Number(h.realAt)} alt={h.alt8 ? Number(h.alt8) / 1e8 : undefined} closed={closed} />
              </div>
            ))}
          </div>
        </Card>

        {net.key === "demo" && sandbox && <Scenarios net={net} v={v} kit={sandbox} actor={actor} onMoved={load} />}

        <div>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="serif text-[28px]">What Suuru did</h2>
            <span className="text-[13px] text-ink-3">updates every 6 s</span>
          </div>
          <div className="space-y-3">
            {trail === null && <Skeleton className="h-28" />}
            {trail?.length === 0 && (
              <Card className="p-5 text-ink-2">
                Nothing yet. Suuru is quiet while your prices are real and your mix is on target.
                {net.key === "demo" ? " Try a scenario above." : ""}
              </Card>
            )}
            {trail?.map((t, i) => <TrailCard key={`${t.at}-${i}`} t={t} net={net} fresh={fresh.has(t.at)} />)}
          </div>
        </div>
      </div>

      <div className="space-y-5">
        <WatcherCard net={net} v={v} w={w} />
        <RulesCard v={v} />
        <LeashCard net={net} v={v} actor={actor} onDone={load} />
        <OwnerCard net={net} v={v} actor={actor} onDone={load} />
      </div>
    </div>
  );
}

function Scenarios({ net, v, kit, actor, onMoved }: { net: Network; v: VaultState; kit: Address; actor: ReturnType<typeof useActor>; onMoved: () => void }) {
  const { market } = useMood();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const closed = market === "CLOSED"; // after hours uses the weekday rules; only a closed market uses patience
  const nv = v.holdings.findIndex((h) => h.symbol === "NVDA");
  const gm = v.holdings.findIndex((h) => h.symbol === "GME");
  const doMove = async (label: string, i: number, factor: number) => {
    setBusy(label);
    setMsg(null);
    try {
      const real = v.holdings[i].real8;
      await moveSandbox(net, actor.wallet!, kit, i, (real * BigInt(Math.round(factor * 10000))) / 10000n);
      setMsg(`${label}: done. Watch the trail below. Suuru usually answers in 1–3 s.`);
      onMoved();
    } catch (e) {
      setMsg(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-medium">Try a scenario on your sandbox</h3>
        <span className="text-[12px] text-ink-3">{closed ? "Market closed now: weekend rules apply" : market === "EXTENDED" ? "After hours now: weekday rules apply" : "Market open now: weekday rules apply"}</span>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <Button variant="quiet" busy={busy === "Crash NVDA"} onClick={() => doMove("Crash NVDA", nv, closed ? 0.82 : 0.9)}>
          {closed ? "Crash NVDA 18%" : "Crash NVDA 10%"}
        </Button>
        <Button variant="quiet" busy={busy === "Squeeze GME"} onClick={() => doMove("Squeeze GME", gm, 1.6)}>
          Squeeze GME +60%
        </Button>
        <Button variant="ghost" busy={busy === "Back to real"} onClick={async () => { await doMove("Back to real", nv, 1); }}>
          NVDA back to the real price
        </Button>
      </div>
      <p className="mt-3 text-[13px] text-ink-3">
        {closed
          ? "While the market is closed, Suuru waits: a crash must last 30 minutes (5 in the demo) before it sells, and a squeeze is sold into once."
          : "While the market is open, the stop-loss sells on an 8% fall. A squeeze is only sold into while the market is closed: right now Suuru will ignore it."}
      </p>
      {msg && <p className="mt-2 text-[14px]">{msg}</p>}
    </Card>
  );
}

function WatcherCard({ net, v, w }: { net: Network; v: VaultState; w: WatcherState | null }) {
  const fuel = w ? Number(formatEther(w.reserves)) : 0;
  const late = v.lastAlive && Date.now() / 1000 - v.lastAlive > 45 * 60;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Your watcher on Reactive</h3>
        <Pill tone={!w?.exists ? "gap" : late ? "loss" : "truth"}>{!w ? "…" : !w.exists ? "being born" : late ? "late" : "alive"}</Pill>
      </div>
      <a className="num mt-1 block text-[12px] text-ink-3 underline decoration-dotted" href={explorer.raddr(net, v.watcher)} target="_blank" rel="noreferrer">
        {v.watcher} on {net.reactive.name}
      </a>
      <dl className="mt-4 grid grid-cols-2 gap-y-3 text-[14px]">
        <dt className="text-ink-3">Reactions</dt>
        <dd className="num text-right">{w ? String(w.reactions) : "…"}</dd>
        <dt className="text-ink-3">Calls to your vault</dt>
        <dd className="num text-right">{w ? String(w.callbacks) : "…"}</dd>
        <dt className="text-ink-3">Last heartbeat</dt>
        <dd className="num text-right">{v.lastAlive ? ago(v.lastAlive) : "waiting for the first tick"}</dd>
        <dt className="text-ink-3">Fuel (sponsored)</dt>
        <dd className="num text-right">{fuel.toFixed(3)} {net.reactive.nativeCurrency.symbol}</dd>
      </dl>
      <div className="mt-2"><FuelGauge reserves={fuel} /></div>
      <p className="mt-3 text-[12px] text-ink-3">
        It hears every trade in your pools and every real-price update, keeps the market clock, and calls your vault when your rules say so.
        Failed calls are retried once with more gas.
      </p>
    </Card>
  );
}

function RulesCard({ v }: { v: VaultState }) {
  const r = v.rules;
  const rows = [
    ["Stop-loss, market open", `${r.stopOpenBps / 100}% below the real-price high`],
    ["Stop-loss, market closed", `${r.stopClosedBps / 100}% below the last real close, lasting ${Math.round(r.patience / 60)} min`],
    ["Squeeze sale (closed only)", `${r.squeezeBps / 100}% above the real close: sell ${r.squeezeSellBps / 100}%${r.buyBack ? ", buy back at the reopen" : ""}`],
    ["Rebalance", `when a holding is ${r.driftBps / 100}% off target`],
    ["Caps", `${usd(r.perActionCap)} per action, ${usd(r.perDayCap)} per day, ${Math.round(r.cooldown / 60)} min apart`],
  ];
  return (
    <Card className="p-5">
      <h3 className="font-medium">Your rules</h3>
      <dl className="mt-3 space-y-2.5 text-[14px]">
        {rows.map(([k, val]) => (
          <div key={k}>
            <dt className="text-ink-3">{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
      {v.window.open && <p className="mt-3 text-[13px] text-reactive">A closed window is open since {new Date(v.window.closedAt * 1000).toLocaleString()}: the weekend report arrives after the reopen.</p>}
    </Card>
  );
}

function LeashCard({ net, v, actor, onDone }: { net: Network; v: VaultState; actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false);
  const none = v.agent === "0x0000000000000000000000000000000000000000";
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Leash for your trading bot</h3>
        {!none && <Pill tone={v.agentFrozen ? "loss" : "truth"}>{v.agentFrozen ? "frozen by Reactive" : "allowed"}</Pill>}
      </div>
      <p className="mt-1 text-[13px] text-ink-2">
        A bot or AI agent may trade your vault inside your caps. More than 5 trades in an hour, or over $50 lost in a day, and your watcher
        freezes it within seconds.
      </p>
      {!none && <div className="num mt-2 text-[12px] text-ink-3">Agent {v.agent}</div>}
      <div className="mt-3 flex gap-2">
        <input value={a} onChange={(e) => setA(e.target.value)} placeholder="0x… agent address" className="num h-10 min-w-0 flex-1 rounded-[6px] border border-border bg-raised px-3 text-[13px]" />
        <Button variant="quiet" busy={busy} disabled={!isAddress(a) || !actor.wallet} onClick={async () => { setBusy(true); try { await setAgent(net, actor.wallet!, v.address, a as Address); onDone(); } finally { setBusy(false); } }}>
          Allow
        </Button>
      </div>
    </Card>
  );
}

function OwnerCard({ net, v, actor, onDone }: { net: Network; v: VaultState; actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (k: string, f: () => Promise<unknown>) => {
    setBusy(k);
    try { await f(); onDone(); } finally { setBusy(null); }
  };
  return (
    <Card className="p-5">
      <h3 className="font-medium">Yours, always</h3>
      <p className="mt-1 text-[13px] text-ink-2">No admin, no upgrade. Pause the rules or take everything out at any time, even without this website.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="quiet" busy={busy === "pause"} disabled={!actor.wallet} onClick={() => run("pause", () => setPaused(net, actor.wallet!, v.address, !v.paused))}>
          {v.paused ? "Resume" : "Pause"}
        </Button>
        <Button variant="ghost" busy={busy === "withdraw"} disabled={!actor.wallet} onClick={() => run("withdraw", async () => { for (const h of v.holdings) await withdrawAll(net, actor.wallet!, v.address, h.token); await withdrawAll(net, actor.wallet!, v.address, net.usd!); })}>
          Withdraw everything
        </Button>
        {net.key === "demo" && (
          <Button variant="ghost" onClick={() => { if (confirm("Forget this demo wallet? Its play money stays on testnet.")) { forgetDemo(); location.reload(); } }}>
            Reset demo
          </Button>
        )}
      </div>
    </Card>
  );
}
