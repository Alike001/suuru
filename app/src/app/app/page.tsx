"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatEther, isAddress, parseEther, type Address, type WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { useAccount, useSwitchChain, useWalletClient } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import { useNetwork } from "@/components/network";
import { useMood } from "@/components/mood";
import { Button, Card, Pill, Skeleton, ago, short, usd, useConfirm } from "@/components/ui";
import { FuelGauge, TrailCard, TruthMeter } from "@/components/signature";
import { NAMES, SYMBOLS, type Network } from "@/config/networks";
import { catalogTokens, explorer, originClient, readTrail, readVault, readWatcher, readDeliveryFuel, vaultOf, findVault, type DeliveryFuel, type Trail, type VaultState, type WatcherState } from "@/lib/chain";
import {
  claimKit, setSandboxReal, demoBegin, demoFinish, demoKey, demoWallet, deposit, forgetDemo, fundDemo, moveSandbox, predictVault, sandboxOf, setAgent, setPaused, setRules, setTargets, rearm, startVault, topUpDelivery, watchToken, withdrawAll, friendly,
  DEFAULT_RULES,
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
  const [onboarding, setOnboarding] = useState(false); // keep the walk-through on screen until the user opens the dashboard
  const [legacy, setLegacy] = useState(false);
  const freshKey = actor.address ? `suuru.fresh.${net.key}.${actor.address}` : "";
  const startFresh = () => {
    try { localStorage.setItem(freshKey, "1"); } catch {}
    refresh();
  };
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!actor.address || !net.live) return setVault(null);
    let live = true;
    let skip = false;
    try { skip = localStorage.getItem(`suuru.fresh.${net.key}.${actor.address}`) === "1"; } catch {}
    findVault(net, actor.address, skip)
      .then((f) => { if (!live) return; setVault(f?.vault ?? null); setLegacy(!!f?.legacy); })
      .catch(() => live && setVault(null));
    return () => {
      live = false;
    };
  }, [net, actor.address, nonce]);

  if (!net.live) return <MainnetSoon />;
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 md:py-14">
      {net.playMoney && (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
          <Pill tone="gap">{net.key === "demo" ? "Demo · play money" : "Testnet · play money"}</Pill>
          <span>{net.blurb}</span>
        </div>
      )}
      {net.key !== "demo" && actor.needsConnect && (
        <Card className="p-5 sm:p-8 text-center">
          <h2 className="serif text-[32px]">Connect a wallet for {net.key === "mainnet" ? "mainnet" : "testnet"}</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-2">
            {net.key === "mainnet" ? "Robinhood Chain, real stock tokens, watched by Reactive Network. You never need REACT." : "Base Sepolia, test stocks that follow real Robinhood prices."} Or switch to Demo above to try without a wallet.
          </p>
          <Button className="mt-5" onClick={() => open()}>Connect wallet</Button>
        </Card>
      )}
      {net.key !== "demo" && actor.wrongChain && (
        <Card className="mb-4 flex items-center justify-between p-4">
          <span>Your wallet is on another network.</span>
          <Button variant="quiet" onClick={() => switchChain({ chainId: net.chain.id })}>Switch to {net.chain.name}</Button>
        </Card>
      )}
      {vault === undefined && actor.address && !onboarding && <Skeleton className="h-64" />}
      {net.key === "demo" && (vault === null || onboarding) && (
        <DemoOnboarding onStart={() => setOnboarding(true)} onDone={() => { setOnboarding(false); refresh(); }} />
      )}
      {net.key !== "demo" && vault === null && actor.address && <TestnetOnboarding actor={actor} onDone={refresh} />}
      {vault && actor.address && !onboarding && legacy && (
        <Card className="mb-5 flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
          <p className="text-[14px] leading-relaxed text-ink-2">
            <b className="text-ink">This vault runs on an earlier version of Suuru.</b> It still works and your money is yours. Today&apos;s
            version adds two protections: a stop-loss needs the real price to agree, and a refused fake crash no longer hides a real one.
            To move over: <i>Withdraw everything</i> below, then start a new vault.
          </p>
          <Button variant="quiet" className="shrink-0" onClick={startFresh}>Start a new vault</Button>
        </Card>
      )}
      {vault && actor.address && !onboarding && <Dashboard net={net} vaultAddr={vault} actor={actor} />}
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
    <ol className="mt-6 grid grid-cols-1 gap-2 md:grid-cols-5">
      {steps.map((s, i) => (
        <li key={s} className={`rounded-[8px] border px-3 py-2.5 text-[13px] ${i < at ? "border-truth/40 text-truth" : i === at ? "border-accent text-ink" : "border-border text-ink-3"}`}>
          <span className="num mr-1.5">{i < at ? "✓" : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

const EXPLAIN = [
  "We create a wallet inside this browser. It only holds play money on a test network, and only you can use it, from this browser.",
  "The Suuru worker sends your demo wallet a little test ETH, so it can pay for its own transactions. Once per wallet.",
  "Your own NVDA stock, with its own trading pool, starting at today's real NVDA price on Robinhood Chain. Only you can move its price.",
  "Your own GameStop stock, $1,000 of play money ($200 NVDA, $200 GME, $600 cash) and your Suuru vault, which holds them.",
  "Reactive Network hears that your vault started and creates your own watcher: a contract that follows every trade in your pools.",
  "Everything is ready. Your watcher is live on Reactive Network. On the dashboard you can crash or squeeze your stocks and watch it act.",
];

function DemoOnboarding({ onStart, onDone }: { onStart: () => void; onDone: () => void }) {
  const { net } = useNetwork();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [stuck, setStuck] = useState(false); // the demo wallet cannot afford the network's gas right now
  const [log, setLog] = useState<{ text: string; tx?: string; reactive?: boolean }[]>([]);
  const add = (text: string, tx?: string, reactive?: boolean) => setLog((l) => [...l, { text, tx, reactive }]);

  /** Base Sepolia's gas price can jump 100x for a while. Say so, instead of failing with a wallet error. */
  const checkGas = async (me: `0x${string}`, gas: bigint, value: bigint) => {
    const c = originClient(net);
    const [bal, price] = await Promise.all([c.getBalance({ address: me }), c.getGasPrice()]);
    const need = (gas * price * 13n) / 10n + value;
    if (bal < need) {
      setStuck(true);
      const gwei = Number(price) / 1e9;
      throw new Error(
        gwei > 0.05
          ? `The test network's gas price is unusually high right now (${gwei.toFixed(2)} gwei, usually 0.01), so this step would cost about ${Number(formatEther(need)).toFixed(4)} ETH and your demo wallet has ${Number(formatEther(bal)).toFixed(4)}. Nothing is lost: start over with a fresh wallet, or try again in a few minutes when it calms down.`
          : `Your demo wallet has ${Number(formatEther(bal)).toFixed(4)} ETH and this step needs about ${Number(formatEther(need)).toFixed(4)}. Nothing is lost: start over with a fresh wallet.`,
      );
    }
  };

  const run = async () => {
    setBusy(true);
    setErr(null);
    setStuck(false);
    onStart();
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
        await checkGas(me, 9_000_000n, 0n);
        const tx = await demoBegin(net, w);
        add("Your sandbox: your own NVDA, at today's real price", tx);
      }
      setStep(3);
      if (!(await vaultOf(net, me))) {
        await checkGas(me, 9_500_000n, parseEther("0.006"));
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
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 md:p-8">
      <h1 className="serif text-[40px] leading-tight">Try Suuru in about a minute</h1>
      <p className="mt-2 max-w-2xl text-ink-2">
        We make you a demo wallet in this browser, give it test ETH, and build your own sandbox: stocks that start at today&apos;s
        real prices, $1,000 of play money in a real Suuru vault, and your own watcher on Reactive Network. Then you can crash or
        squeeze your stocks and watch Suuru react.
      </p>
      <Steps steps={["Demo wallet", "Test ETH", "Your sandbox", "Your vault", "Your watcher on Reactive"]} at={step} />
      <p className="mt-6 max-w-2xl rounded-[8px] border border-hairline bg-raised p-4 text-[15px] leading-relaxed text-ink-2">
        <span className="font-medium text-ink">{["Step 1 · ", "Step 2 · ", "Step 3 · ", "Step 4 · ", "Step 5 · ", "Done · "][step]}</span>
        {EXPLAIN[step]}
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {step < 5 ? (
          <Button onClick={run} busy={busy}>{step === 0 ? "Start the demo" : busy ? "Working…" : "Continue"}</Button>
        ) : (
          <Button onClick={onDone}>Open my dashboard →</Button>
        )}
        {stuck && !busy && (
          <Button variant="quiet" onClick={() => { forgetDemo(); location.reload(); }}>Start over with a fresh wallet</Button>
        )}
      </div>
      {err && <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-loss">{err}</p>}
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
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(null), 5000);
    return () => clearTimeout(id);
  }, [hint]);
  const total = picks.reduce((a, i) => a + (weights[i] || 0), 0);
  const go = async (what: string, f: () => Promise<unknown>) => {
    setBusy(what);
    setErr(null);
    try {
      await f();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(null);
    }
  };
  // Tokens already moved to the vault's address in an earlier, unfinished try (the vault is created there on Start).
  const [waiting, setWaiting] = useState<string[]>([]);
  useEffect(() => {
    if (!actor.address) return;
    let live = true;
    (async () => {
      const v = await predictVault(net, actor.address!);
      const stocks = await catalogTokens(net);
      const c = originClient(net);
      const names: string[] = [];
      for (const [t, sym] of [...stocks.map((x) => [x.token, SYMBOLS[x.i]] as const), [net.usd!, net.usdSymbol] as const]) {
        const b = await c.readContract({ address: t, abi: tokenAbi, functionName: "balanceOf", args: [v] });
        if (b > 0n) names.push(sym);
      }
      if (live) setWaiting(names);
    })().catch(() => {});
    return () => { live = false; };
  }, [net, actor.address, busy]);
  const start = () =>
    go("start", async () => {
      const w = actor.wallet!;
      // 1) move the chosen tokens and the dollars to the vault's address first (it is known before the vault exists),
      //    so the vault is born full and Suuru never sees a half-funded vault (problem #28).
      const v = await predictVault(net, actor.address!);
      const stocks = await catalogTokens(net);
      const c = originClient(net);
      for (const t of [...picks.map((i) => stocks[i].token), net.usd!]) {
        const bal = await c.readContract({ address: t, abi: tokenAbi, functionName: "balanceOf", args: [actor.address!] });
        if (bal > 0n) await deposit(net, w, t, v, bal);
      }
      // 2) then start: the vault is created at that address, already holding everything
      const main = net.key === "mainnet";
      await startVault(net, w, picks, picks.map((i) => (weights[i] || 0) * 100), main ? 500_000_000_000_000n : 1_000_000_000_000_000n, main ? 0n : 2_000_000_000_000_000n);
      onDone();
    });
  const addToWallet = () =>
    go("watch", async () => {
      const stocks = await catalogTokens(net);
      await watchToken(actor.wallet!, net.usd!, net.usdSymbol, 6);
      for (const s of stocks) await watchToken(actor.wallet!, s.token, SYMBOLS[s.i], 18);
      setHint("Your wallet can now show tUSD and the five stocks by name.");
    });
  return (
    <Card className="p-5 md:p-8">
      <h1 className="serif text-[40px] leading-tight">Start Suuru on {net.key === "mainnet" ? "Robinhood Chain" : "testnet"}</h1>
      <p className="mt-2 text-ink-2">
        {net.key === "mainnet"
          ? "Real stock tokens. Hold USDG and the stocks you pick in this wallet: Suuru moves them into your own vault. Your watcher's fuel on Reactive is sponsored: you never need REACT. Not audited: small amounts only."
          : "Test stocks follow real Robinhood prices every minute. Your watcher's fuel on Reactive is sponsored."}
      </p>
      {net.kit && (
        <div className="mt-6 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="quiet" busy={busy === "eth"} onClick={() => go("eth", async () => { await fundDemo(net, actor.address!); setHint("Test ETH arrived in your wallet."); })}>
              1 · Get test ETH for gas
            </Button>
            <Button variant="quiet" busy={busy === "claim"} onClick={() => go("claim", async () => { await claimKit(net, actor.wallet!); setHint("Your test kit is in your wallet: $1,000 of tUSD and $100 of each stock."); })}>
              2 · Get a test kit ($1,000 + $100 of each stock)
            </Button>
            <Button variant="ghost" busy={busy === "watch"} onClick={addToWallet}>
              Show the tokens by name in my wallet
            </Button>
          </div>
          <p className="text-[13px] text-ink-3">
            Already have Base Sepolia ETH? Skip step 1. Both are free play money, once per wallet per day. Test tokens are new to your wallet, so
            it would call them &ldquo;Unknown&rdquo; when you move them: press <b className="text-ink-2">Show the tokens by name</b> once (your wallet asks
            you to add six tokens) and it will say NVDA, TSLA and so on instead.
          </p>
          {hint && <p className="land text-[14px] text-truth">{hint}</p>}
        </div>
      )}
      <div className="mt-8 font-medium">{net.kit ? "3" : "1"} · Your basket (the rest stays cash)</div>
      <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-5">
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
      <p className="mt-6 text-[13px] text-ink-3">
        Your wallet will ask you to confirm one transaction per token (moving it to your vault&apos;s address), then one to start: the vault
        is born already holding everything. Suuru only looks after what is inside the vault, never your wallet.
        {net.key === "mainnet" && " Starting also puts 0.0005 ETH (about $0.80) into your vault as delivery fuel: every call from Reactive to your vault is paid from it, about ten days' worth. The dashboard shows what is left and lets you add more. Keep a little more ETH in the wallet for gas."}
      </p>
      {waiting.length > 0 && (
        <p className="mt-3 rounded-[6px] border border-border bg-raised p-3 text-[14px] text-ink-2">
          Already waiting at your vault&apos;s address from an earlier try: <b className="text-ink">{waiting.join(", ")}</b>. Nothing is lost:
          press Start to move the rest and create the vault there, holding everything.
        </p>
      )}
      <Button className="mt-3" busy={busy === "start"} disabled={!picks.length || total > 100 || !actor.wallet} onClick={start}>
        {net.kit ? "4" : "2"} · Start Suuru and move my {net.kit ? "kit" : "tokens"} into the vault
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
  const [dfuel, setDfuel] = useState<DeliveryFuel | null>(null);
  const [trail, setTrail] = useState<Trail[] | null>(null);
  const [sandbox, setSandbox] = useState<Address | null>(null);
  const seen = useRef<Set<number>>(new Set());
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [rearming, setRearming] = useState<string | null>(null);

  const load = useCallback(async () => {
    const st = await readVault(net, vaultAddr);
    setV(st);
    readWatcher(net, st.watcher).then(setW).catch(() => {});
    readDeliveryFuel(net, vaultAddr).then(setDfuel).catch(() => {});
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
  const doRearm = async (h: { symbol: string }) => {
    if (!v || !actor.wallet) return;
    const idx = v.holdings.findIndex((x) => x.symbol === h.symbol);
    setRearming(h.symbol);
    try {
      await rearm(net, actor.wallet, vaultAddr, idx);
      await load();
    } catch {
      /* the wallet message is shown by the wallet itself */
    } finally {
      setRearming(null);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 6000);
    if (net.key === "demo" && actor.address) sandboxOf(net, actor.address).then(setSandbox);
    return () => clearInterval(id);
  }, [load, net, actor.address]);

  if (!v) return <Skeleton className="h-96" />;
  const closed = market === "CLOSED";
  return (
    <div className="space-y-8">
    <Intro />
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] [&>*]:min-w-0">
      <div className="space-y-8">
        {v.total < 1_000_000n && <EmptyBanner net={net} v={v} actor={actor} onDone={load} />}
        <Card className="p-7 md:p-8">
          <div className="text-[13px] text-ink-3">Your vault · {short(v.address)}</div>
          <div className="serif mt-1 text-[56px] leading-none num">{usd(v.total)}</div>
          <div className="mt-2 text-[14px] text-ink-2">
            {usd(v.cash)} cash · {v.holdings.length} stocks · {v.total < 1_000_000n ? "nothing to watch yet" : v.paused ? "paused" : "Suuru is watching"}
          </div>
          <div className="mt-4 divide-y divide-hairline">
            {v.holdings.map((h) => (
              <div key={h.token}>
                {h.stopped && (
                  <div className="mt-3 flex flex-col gap-2 rounded-[8px] border border-border bg-raised p-3 text-[13px] sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-ink-2">
                      <b className="text-ink">{h.symbol} was sold by your stop-loss</b> and stays in cash. Suuru will not buy it back until you re-arm it.
                    </span>
                    <Button variant="quiet" className="shrink-0" busy={rearming === h.symbol} disabled={!actor.wallet} onClick={() => doRearm(h)}>
                      Re-arm {h.symbol}
                    </Button>
                  </div>
                )}
                <TruthMeter symbol={h.symbol} name={`${(Number(h.balance) / 10 ** h.dec).toFixed(4)} held · ${usd(h.value)} · target ${h.target / 100}%`} traded={Number(h.pool8) / 1e8} real={Number(h.real8) / 1e8} realAt={Number(h.realAt)} alt={h.alt8 ? Number(h.alt8) / 1e8 : undefined} closed={closed} />
              </div>
            ))}
          </div>
        </Card>

        {net.key === "demo" && sandbox && <Scenarios net={net} v={v} kit={sandbox} actor={actor} onMoved={load} />}

        <div>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="serif text-[32px]">What Suuru did</h2>
            <span className="text-[13px] text-ink-3">updates every 6 s</span>
          </div>
          <div className="space-y-4">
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

      <div className="space-y-8">
        <WatcherCard net={net} v={v} w={w} dfuel={dfuel} actor={actor} onDone={load} empty={v.total < 1_000_000n} />
        <RulesCard net={net} v={v} actor={actor} onDone={load} />
        <AlertsCard v={v} />
        <LeashCard net={net} v={v} actor={actor} onDone={load} />
        <OwnerCard net={net} v={v} actor={actor} onDone={load} />
      </div>
    </div>
    </div>
  );
}

function Intro() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      setOpen(localStorage.getItem("suuru.intro") !== "seen");
    } catch {}
  }, []);
  if (!open) return null;
  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem("suuru.intro", "seen");
    } catch {}
  };
  return (
    <Card className="p-5 sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <h2 className="serif text-[28px]">How to read this page</h2>
        <Button variant="ghost" onClick={close}>Got it</Button>
      </div>
      <ol className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-4">
        {[
          ["Your vault", "What you own. Each stock has a truth meter: the dot is the traded price, the green tick is the real price."],
          ["Try a scenario", "Crash or squeeze your own sandbox stock. It is a real trade on testnet."],
          ["What Suuru did", "Each action in three steps: the trade it saw, the decision on Reactive, what your vault did, and how fast."],
          ["Your watcher", "Your own contract on Reactive Network. Alive, fuelled, and you can ask Reactive to check its health."],
        ].map(([t, d], i) => (
          <li key={t}>
            <div className="num text-[13px] text-accent">0{i + 1}</div>
            <div className="mt-1 font-medium">{t}</div>
            <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{d}</p>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Scenarios({ net, v, kit, actor, onMoved }: { net: Network; v: VaultState; kit: Address; actor: ReturnType<typeof useActor>; onMoved: () => void }) {
  const { market } = useMood();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const closed = market === "CLOSED"; // after hours uses the weekday rules; only a closed market uses patience
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 8000);
    return () => clearTimeout(id);
  }, [msg]);
  const nv = v.holdings.findIndex((h) => h.symbol === "NVDA");
  const gm = v.holdings.findIndex((h) => h.symbol === "GME");
  const run = async (label: string, f: () => Promise<unknown>, after: string) => {
    setBusy(label);
    setMsg(null);
    try {
      await f();
      setMsg(after);
      onMoved();
    } catch (e) {
      setMsg(friendly(e));
    } finally {
      setBusy(null);
    }
  };
  const real = (i: number) => v.holdings[i].real8;
  const at = (x: bigint, f: number) => (x * BigInt(Math.round(f * 10000))) / 10000n;
  const realCrash = () =>
    run("real", async () => {
      await setSandboxReal(net, actor.wallet!, kit, nv, at(real(nv), 0.9));
      await moveSandbox(net, actor.wallet!, kit, nv, at(real(nv), 0.9));
    }, "Real crash: both prices fell. Watch the trail: Suuru should sell in about 1–3 s. The stock then stays sold: use Re-arm under its meter to try again.");
  const fakeCrash = () =>
    run("fake", () => moveSandbox(net, actor.wallet!, kit, nv, at(real(nv), 0.9)),
      "One pool dumped, the real price held: Suuru should refuse to sell. Watch the trail for “held back”, then press Undo to put the pool back.");
  // While the market is closed the real price is frozen at Friday's close: only the pool can move, and Suuru waits to see if the fall lasts.
  const closedCrash = () =>
    run("closed", async () => {
      const target = at(real(nv), 0.82);
      const cur = v.holdings[nv].pool8;
      // pressing it again after the patience time nudges the pool a little lower, which makes the watcher judge the fall again
      await moveSandbox(net, actor.wallet!, kit, nv, cur <= at(target, 1.01) ? at(cur, 0.995) : target);
    }, "NVDA's pool fell 18% and the real price is frozen at Friday's close. Suuru waits to see if the fall lasts (5 minutes here, 30 in real life). Press this again after 5 minutes and it sells. Press Undo first and nothing is sold.");
  const squeeze = () => run("squeeze", () => moveSandbox(net, actor.wallet!, kit, gm, at(real(gm), 1.6)), closed ? "Squeeze while closed: Suuru sells 25% into it." : "A squeeze is only sold into while the market is closed: right now Suuru ignores it.");
  const reset = () =>
    run("reset", async () => {
      const base = v.holdings[nv].real8;
      await moveSandbox(net, actor.wallet!, kit, nv, base);
    }, "NVDA's pool is back at its real price.");
  return (
    <Card className="p-5 sm:p-7">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <h3 className="font-medium">Try a scenario on your sandbox</h3>
        <span className="text-[12px] text-ink-3">{closed ? "Market closed now: weekend rules apply" : market === "EXTENDED" ? "After hours now: weekday rules apply" : "Market open now: weekday rules apply"}</span>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
        {closed ? (
          <Button variant="quiet" busy={busy === "closed"} onClick={closedCrash}>NVDA falls 18% and stays down</Button>
        ) : (
          <>
            <Button variant="quiet" busy={busy === "real"} onClick={realCrash}>Real crash: NVDA market −10%</Button>
            <Button variant="quiet" busy={busy === "fake"} onClick={fakeCrash}>Fake crash: one NVDA pool dumped</Button>
          </>
        )}
        <Button variant="quiet" busy={busy === "squeeze"} onClick={squeeze}>Squeeze GME +60%</Button>
        <Button variant="quiet" busy={busy === "reset"} onClick={reset}>Undo: put the NVDA pool back at the real price</Button>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-3">
        {closed ? (
          <>
            The market is <b className="text-ink-2">closed</b>: the real price is frozen at Friday&apos;s close, so Suuru cannot tell a real fall from thin
            weekend trading. It <b className="text-ink-2">waits</b>: only a fall of 15% or more that lasts the patience time is sold, and if the price
            bounces back, nothing is sold. A <b className="text-ink-2">squeeze</b> (a token far above its real price) is sold into at once, and bought
            back at the reopen.
          </>
        ) : (
          <>
            A <b className="text-ink-2">real crash</b> moves both the real price and the token. A <b className="text-ink-2">fake crash</b> dumps only the
            trading pool, as a manipulator would. The market is {market === "OPEN" ? "open" : "in after hours"} now, so the weekday rules apply: Suuru
            sells a real 8% fall, refuses a pool that falls alone, and ignores squeezes.
          </>
        )}
      </p>
      {msg && <p className="mt-2 text-[14px]">{msg}</p>}
    </Card>
  );
}

/** How long the fuel lasts at the rate it has really been burning while this page was open (null until measured). */
function useFuelHours(fuel: number, on: boolean): number | null {
  const first = useRef<{ t: number; r: number } | null>(null);
  const [hours, setHours] = useState<number | null>(null);
  useEffect(() => {
    if (!on) return;
    const now = Date.now();
    const f = first.current;
    if (!f || fuel > f.r) {
      first.current = { t: now, r: fuel }; // first reading, or a top-up: start measuring again
      setHours(null);
      return;
    }
    const secs = (now - f.t) / 1000;
    const burned = f.r - fuel;
    if (secs >= 90 && burned > 0) setHours(fuel / (burned / secs) / 3600);
  }, [fuel, on]);
  return hours;
}

function fmtHours(h: number): string {
  if (h >= 48) return `about ${Math.round(h / 24)} days`;
  if (h >= 2) return `about ${Math.round(h)} hours`;
  return `about ${Math.max(1, Math.round(h * 60))} minutes`;
}

function DeliveryFuelRow({ net, v, dfuel, actor, onDone }: { net: Network; v: VaultState; dfuel: DeliveryFuel | null; actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!dfuel) return null;
  const main = net.key === "mainnet";
  const topWei = main ? 500_000_000_000_000n : 1_000_000_000_000_000n; // 0.0005 / 0.001 ETH
  const perDay = main ? 7.7 : 93; // heartbeats a day: every ~3 h on mainnet, every ~15 min on testnet
  const net_ = dfuel.reserves > dfuel.debt ? dfuel.reserves - dfuel.debt : 0n;
  const days = dfuel.costPerDelivery > 0n ? Number(net_) / (Number(dfuel.costPerDelivery) * perDay) : 0;
  const low = dfuel.debt > 0n || net_ === 0n || days < 2;
  const sym = net.chain.nativeCurrency.symbol;
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await topUpDelivery(net, actor.wallet!, v.address, topWei);
      onDone();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 rounded-[8px] border border-border bg-raised p-3 text-[13px]">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-ink-3">Delivery fuel (your vault&apos;s {sym})</span>
        <span className="num">{Number(formatEther(net_)).toFixed(5)} {sym}</span>
      </div>
      <p className={`mt-1 ${low ? "text-loss" : "text-ink-3"}`}>
        {net_ === 0n
          ? "Empty: deliveries from your watcher stop until you add some."
          : `About ${days >= 2 ? `${Math.round(days)} days` : `${Math.max(1, Math.round(days * 24))} hours`} of heartbeats at today's gas price.`}{" "}
        Every call from Reactive to your vault is paid from this, about {Number(formatEther(dfuel.costPerDelivery)).toFixed(6)} {sym} each.
      </p>
      <Button variant="quiet" className="mt-2" busy={busy} disabled={!actor.wallet} onClick={go}>
        Add {formatEther(topWei)} {sym}
      </Button>
      {err && <p className="mt-2 text-loss">{err}</p>}
    </div>
  );
}

function WatcherCard({ net, v, w, dfuel, actor, onDone, empty }: { net: Network; v: VaultState; w: WatcherState | null; dfuel: DeliveryFuel | null; actor: ReturnType<typeof useActor>; onDone: () => void; empty: boolean }) {
  const fuel = w ? Number(formatEther(w.reserves)) : 0;
  const hoursLeft = useFuelHours(fuel, !!w?.exists);
  const main = net.key === "mainnet";
  const late = v.lastAlive && Date.now() / 1000 - v.lastAlive > (net.key === "mainnet" ? 8 * 3600 : 45 * 60);
  return (
    <Card className="p-5 sm:p-7">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Your watcher on Reactive</h3>
        <Pill tone={!w?.exists || empty ? "gap" : late ? "loss" : "truth"}>{!w ? "…" : !w.exists ? "being born" : empty ? "resting" : late ? "late" : "alive"}</Pill>
      </div>
      <a className="num mt-1 block text-[12px] text-ink-3 underline decoration-dotted" href={explorer.raddr(net, v.watcher)} target="_blank" rel="noreferrer">
        <span className="sm:hidden">{short(v.watcher)}</span>
        <span className="hidden sm:inline">{v.watcher}</span> on {net.reactive.name}
      </a>
      <dl className="mt-4 grid grid-cols-2 gap-y-3 text-[14px]">
        <dt className="text-ink-3">Reactions</dt>
        <dd className="num text-right">{w ? String(w.reactions) : "…"}</dd>
        <dt className="text-ink-3">Calls to your vault</dt>
        <dd className="num text-right">{w ? String(w.callbacks) : "…"}</dd>
        <dt className="text-ink-3">Last heartbeat</dt>
        <dd className={`text-right ${v.lastAlive ? "num" : "text-ink-2"}`}>{v.lastAlive ? ago(v.lastAlive) : "first one soon"}</dd>
        <dt className="text-ink-3">Fuel (sponsored)</dt>
        <dd className="num text-right">{fuel.toFixed(3)} {net.reactive.nativeCurrency.symbol}</dd>
      </dl>
      <div className="mt-2"><FuelGauge reserves={fuel} low={main ? 4 : 1} max={main ? 20 : 3} /></div>
      {hoursLeft !== null && (
        <p className="mt-2 text-[12px] text-ink-3">At the rate it is burning now, this fuel lasts {fmtHours(hoursLeft)}. A busy stock pool burns faster than a quiet one.</p>
      )}
      {w?.exists && empty && fuel < (main ? 3 : 1) && (
        <p className="mt-3 rounded-[8px] border border-border p-3 text-[13px] text-ink-2">
          Resting: your vault holds no money, so Suuru does not top this watcher up. Its fuel runs down on its own, and it is refuelled again
          as soon as you put your tokens back.
        </p>
      )}
      {w?.exists && !empty && fuel < 0.05 && (
        <p className="mt-3 rounded-[8px] border border-loss/40 p-3 text-[13px] text-loss">
          Out of fuel: your watcher cannot react until it is refilled. Suuru&apos;s sponsor tops watchers up; if this stays, tell us on the status page.
        </p>
      )}
      <p className="mt-4 text-[13px] leading-relaxed text-ink-3">
        What is this? Your own contract on Reactive Network. It hears every trade in your pools and every real-price update, keeps the
        market clock, and calls your vault when your rules say so. Its fuel is paid for by Suuru.
      </p>
      <DeliveryFuelRow net={net} v={v} dfuel={dfuel} actor={actor} onDone={onDone} />
      <CheckWatcher net={net} rc={v.watcher} />
    </Card>
  );
}

function CheckWatcher({ net, rc }: { net: Network; rc: Address }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ health: string; subs: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const check = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`${net.worker}/check?rc=${rc}&network=${net.key === "mainnet" ? "mainnet" : "lasna"}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      const first = (t: string) => (t.split("\n")[0] || "").replace(/\*\*/g, "");
      setRes({ health: first(j.health.text), subs: first(j.subscriptions.text) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-5 border-t border-hairline pt-5">
      <Button variant="quiet" busy={busy} onClick={check}>Ask Reactive to check my watcher</Button>
      {res && (
        <div className="land mt-4 space-y-2 rounded-[8px] border border-hairline bg-raised p-4 text-[13px]">
          <div className="text-ink-3">Answer from Reactive&apos;s own diagnosis service (Reactive MCP):</div>
          <div>{res.health}</div>
          <div>{res.subs}</div>
        </div>
      )}
      {err && <div className="mt-3 text-[13px] text-loss">{err}</div>}
    </div>
  );
}

function RulesCard({ net, v, actor, onDone }: { net: Network; v: VaultState; actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const r = v.rules;
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mix, setMix] = useState(v.holdings.map((h) => h.target / 100));
  const [mixBusy, setMixBusy] = useState(false);
  const [mixErr, setMixErr] = useState<string | null>(null);
  const [f, setF] = useState({
    stopOpen: r.stopOpenBps / 100, stopClosed: r.stopClosedBps / 100, patience: Math.round(r.patience / 60), squeeze: r.squeezeBps / 100,
    squeezeSell: r.squeezeSellBps / 100, buyBack: r.buyBack, drift: r.driftBps / 100, perAction: Number(r.perActionCap) / 1e6,
    perDay: Number(r.perDayCap) / 1e6, cooldown: Math.round(r.cooldown / 60), slippage: r.slippageBps / 100,
  });
  const rows = [
    ["Stop-loss, market open or after hours", `${r.stopOpenBps / 100}% below the real-price high`],
    ["Stop-loss, market closed", `${r.stopClosedBps / 100}% below the last real close, lasting ${Math.round(r.patience / 60)} min`],
    ["Squeeze sale (closed only)", `${r.squeezeBps / 100}% above the real close: sell ${r.squeezeSellBps / 100}%${r.buyBack ? ", buy back at the reopen" : ""}`],
    ["Rebalance", `when a holding is ${r.driftBps / 100}% off target`],
    ["Caps", `${usd(r.perActionCap)} per action, ${usd(r.perDayCap)} per day, ${Math.round(r.cooldown / 60)} min apart`],
  ];
  const problem =
    f.stopOpen <= 0 || f.stopOpen >= 100 ? "The open-market stop-loss must be between 0 and 100%." :
    f.stopClosed < f.stopOpen || f.stopClosed >= 100 ? "The closed-market stop-loss must be at least as deep as the open one." :
    f.patience > 1440 ? "Patience can be at most a day." :
    f.squeeze <= 0 || f.squeezeSell > 100 ? "Check the squeeze numbers." :
    f.drift <= 0 || f.drift >= 100 ? "The rebalance band must be between 0 and 100%." :
    f.slippage > 10 ? "Slippage can be at most 10%." :
    f.perAction <= 0 || f.perDay < f.perAction ? "The daily cap must be at least the per-action cap." :
    f.cooldown > 1440 ? "The cooldown can be at most a day." : null;
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await setRules(net, actor.wallet!, v.address, {
        ...DEFAULT_RULES,
        stopOpenBps: Math.round(f.stopOpen * 100), stopClosedBps: Math.round(f.stopClosed * 100), patience: Math.round(f.patience * 60),
        squeezeBps: Math.round(f.squeeze * 100), squeezeSellBps: Math.round(f.squeezeSell * 100), buyBack: f.buyBack, driftBps: Math.round(f.drift * 100),
        perActionCap: BigInt(Math.round(f.perAction * 1e6)), perDayCap: BigInt(Math.round(f.perDay * 1e6)), cooldown: Math.round(f.cooldown * 60),
        slippageBps: Math.round(f.slippage * 100),
      });
      setEdit(false);
      onDone();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const mixSum = mix.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  const mixProblem = mix.some((x) => !Number.isFinite(x) || x < 0 || x > 100) || mixSum > 100 ? "The shares must be between 0 and 100% and add up to at most 100%." : null;
  const saveMix = async () => {
    setMixBusy(true);
    setMixErr(null);
    try {
      await setTargets(net, actor.wallet!, v.address, mix.map((x) => Math.round(x * 100)));
      setEdit(false);
      onDone();
    } catch (e) {
      setMixErr(friendly(e));
    } finally {
      setMixBusy(false);
    }
  };
  const num = (k: keyof typeof f, label: string, unit: string, help: string) => (
    <label className="block">
      <span className="text-[13px] text-ink-3">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        <input type="number" min={0} step="any" value={f[k] as number} onChange={(e) => setF((x) => ({ ...x, [k]: Number(e.target.value) }))} className="num h-9 w-24 rounded-[6px] border border-border bg-raised px-2 text-[14px]" />
        <span className="text-[13px] text-ink-2">{unit}</span>
      </span>
      <span className="mt-1 block text-[12px] text-ink-3">{help}</span>
    </label>
  );
  return (
    <Card className="p-5 sm:p-7">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Your rules</h3>
        {!edit && <Button variant="ghost" disabled={!actor.wallet} onClick={() => setEdit(true)}>Edit</Button>}
      </div>
      {!edit ? (
        <dl className="mt-3 space-y-2.5 text-[14px]">
          {rows.map(([k, val]) => (
            <div key={k}>
              <dt className="text-ink-3">{k}</dt>
              <dd>{val}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="mt-4 space-y-5">
          <p className="text-[13px] text-ink-2">One set of rules for every stock in this vault. Your watcher on Reactive picks up the change within seconds.</p>
          {num("stopOpen", "Stop-loss while the market is open or in after hours", "% fall", "Sell when the price falls this far below its real-price high.")}
          {num("stopClosed", "Stop-loss while the market is closed (nights, weekends, holidays)", "% fall", "Only a fall at least this deep counts, and it must last (below).")}
          {num("patience", "…and it must last", "minutes", "Patience: a fake crash usually bounces back within this time.")}
          {num("squeeze", "Squeeze sale while closed", "% above", "If the token trades this far above the real price…")}
          {num("squeezeSell", "…sell this share", "%", "…sell this much of the holding to the people overpaying.")}
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={f.buyBack} onChange={(e) => setF((x) => ({ ...x, buyBack: e.target.checked }))} /> Buy it back when the market reopens
          </label>
          {num("drift", "Rebalance band", "% off target", "Rebalance only when a holding drifts this far from its target.")}
          {num("perAction", "Most per action", "$", "No single action moves more than this.")}
          {num("perDay", "Most per day", "$", "Never more than this in one day.")}
          {num("cooldown", "Time between actions", "minutes", "A pause after every action.")}
          {num("slippage", "Worst price accepted", "%", "Refuse a trade more than this worse than the price Suuru saw.")}
          <div className="space-y-3 border-t border-hairline pt-5">
            <div className="font-medium">Your mix</div>
            <p className="text-[13px] text-ink-3">The share of the vault each stock should hold. The rest stays cash. Suuru rebalances toward it.</p>
            <div className="grid grid-cols-2 gap-3">
              {v.holdings.map((h, i) => (
                <label key={h.token} className="block">
                  <span className="text-[13px] text-ink-3">{h.symbol}</span>
                  <span className="mt-1 flex items-center gap-2">
                    <input type="number" min={0} max={100} step="any" value={mix[i]} onChange={(e) => setMix((m) => m.map((x, j) => (j === i ? Number(e.target.value) : x)))} className="num h-9 w-24 rounded-[6px] border border-border bg-raised px-2 text-[14px]" />
                    <span className="text-[13px] text-ink-2">%</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="text-[12px] text-ink-3">
              {mixSum}% in stocks, {Math.max(0, 100 - mixSum)}% cash. The stocks themselves are chosen when a vault starts; to hold a different set, use another wallet (each wallet has one vault).
            </p>
            {mixProblem && <p className="text-[13px] text-loss">{mixProblem}</p>}
            {mixErr && <p className="text-[13px] text-loss">{mixErr}</p>}
            <Button variant="quiet" busy={mixBusy} disabled={!!mixProblem} onClick={saveMix}>Save mix</Button>
          </div>
          {problem && <p className="text-[13px] text-loss">{problem}</p>}
          {err && <p className="text-[13px] text-loss">{err}</p>}
          <div className="flex gap-2">
            <Button busy={busy} disabled={!!problem} onClick={save}>Save rules</Button>
            <Button variant="ghost" onClick={() => setEdit(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {v.window.open && <p className="mt-3 text-[13px] text-reactive">A closed window is open since {new Date(v.window.closedAt * 1000).toLocaleString()}: the weekend report arrives after the reopen.</p>}
    </Card>
  );
}

function AlertsCard({ v }: { v: VaultState }) {
  return (
    <Card className="p-5 sm:p-7">
      <h3 className="font-medium">Set it and forget it, with a message when it matters</h3>
      <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
        Get a Telegram message when Suuru sells, rebalances, holds back a fake crash, freezes your trading bot, runs low on fuel, or sends the
        weekend report. The bot is read-only: it can never move your money.
      </p>
      <a
        href={`https://t.me/SuuruAlertBot?start=${v.address}`}
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex h-10 items-center rounded-[6px] border border-border bg-raised px-4 text-[14px] font-medium hover:bg-surface"
      >
        Get alerts on Telegram
      </a>
      <p className="mt-2 text-[12px] text-ink-3">Opens @SuuruAlertBot with this vault filled in: press Start.</p>
    </Card>
  );
}

function LeashCard({ net, v, actor, onDone }: { net: Network; v: VaultState; actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false);
  const none = v.agent === "0x0000000000000000000000000000000000000000";
  return (
    <Card className="p-5 sm:p-7">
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

/** The tokens of this vault's stocks (and its dollars) that sit in the owner's wallet, outside the vault. */
function useWalletTokens(net: Network, v: VaultState, owner: Address | null | undefined) {
  const [wallet, setWallet] = useState<{ token: Address; symbol: string; bal: bigint; dec: number }[]>([]);
  useEffect(() => {
    if (!owner) return;
    const c = originClient(net);
    const list = [...v.holdings.map((h) => ({ token: h.token, symbol: h.symbol, dec: h.dec })), { token: net.usd!, symbol: net.usdSymbol, dec: 6 }];
    Promise.all(list.map(async (t) => ({ ...t, bal: await c.readContract({ address: t.token, abi: tokenAbi, functionName: "balanceOf", args: [owner] }) })))
      .then((r) => setWallet(r.filter((x) => x.bal > 0n)))
      .catch(() => {});
  }, [net, v, owner]);
  return wallet;
}

/** Shown instead of "Suuru is watching" when the vault holds under $1: calm, one clear action, honest about one vault per wallet. */
function EmptyBanner({ net, v, actor, onDone }: { net: Network; v: VaultState; actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const wallet = useWalletTokens(net, v, actor.address);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const back = async () => {
    setBusy(true);
    setErr(null);
    try {
      for (const t of wallet) await deposit(net, actor.wallet!, t.token, v.address, t.bal);
      onDone();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="border-border p-5 sm:p-7">
      <div className="flex items-center gap-2">
        <Pill tone="gap">resting</Pill>
        <h3 className="font-medium">Nothing to watch yet: this vault is empty</h3>
      </div>
      {wallet.length > 0 ? (
        <>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
            Your tokens are in your wallet, outside the vault ({wallet.map((t) => `${(Number(t.bal) / 10 ** t.dec).toFixed(t.dec === 6 ? 2 : 4)} ${t.symbol}`).join(", ")}).
            Put them back and Suuru looks after them again, with the same rules.
          </p>
          <Button className="mt-3" busy={busy} disabled={!actor.wallet} onClick={back}>Put it back in the vault</Button>
        </>
      ) : (
        <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
          Send tokens of the stocks below, and dollars, to this vault&apos;s address and Suuru starts looking after them.
        </p>
      )}
      <p className="mt-3 text-[13px] leading-relaxed text-ink-3">
        Each wallet has one vault, and its rules stay (edit them below). {net.key === "demo"
          ? "To start over with fresh play money, press Reset demo at the bottom of the page."
          : "To try a different set of stocks, use another wallet: it gets its own vault."}
        {" "}While a vault is empty Suuru does not fuel its watcher; it wakes up as soon as there is money again.
      </p>
      {err && <p className="mt-2 text-[13px] text-loss">{err}</p>}
    </Card>
  );
}

function OwnerCard({ net, v, actor, onDone }: { net: Network; v: VaultState; actor: ReturnType<typeof useActor>; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, ask] = useConfirm();
  const wallet = useWalletTokens(net, v, actor.address);
  const run = async (k: string, f: () => Promise<unknown>) => {
    setBusy(k);
    try { await f(); onDone(); } finally { setBusy(null); }
  };
  return (
    <Card className="p-5 sm:p-7">
      {dialog}
      <h3 className="font-medium">Yours, always</h3>
      <p className="mt-1 text-[13px] text-ink-2">No admin, no upgrade. Pause the rules or take everything out at any time, even without this website.</p>
      {wallet.length > 0 && (
        <div className="mt-4 rounded-[8px] border border-hairline bg-raised p-4 text-[13px]">
          <div className="text-ink-3">In your wallet, outside the vault (Suuru is not looking after these):</div>
          <div className="num mt-1.5">{wallet.map((t) => `${(Number(t.bal) / 10 ** t.dec).toFixed(t.dec === 6 ? 2 : 4)} ${t.symbol}`).join(" · ")}</div>
          <Button
            className="mt-3"
            variant="quiet"
            busy={busy === "back"}
            disabled={!actor.wallet}
            onClick={() => run("back", async () => { for (const t of wallet) await deposit(net, actor.wallet!, t.token, v.address, t.bal); })}
          >
            Put it back in the vault
          </Button>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="quiet" busy={busy === "pause"} disabled={!actor.wallet} onClick={() => run("pause", () => setPaused(net, actor.wallet!, v.address, !v.paused))}>
          {v.paused ? "Resume" : "Pause"}
        </Button>
        <Button
          variant="ghost"
          busy={busy === "withdraw"}
          disabled={!actor.wallet || v.total === 0n}
          onClick={async () => {
            const ok = await ask({
              title: "Move everything to your wallet?",
              body: <>All {usd(v.total)} leaves your vault for your own wallet. Suuru will have nothing to look after until you put it back. You can do that any time from this page.</>,
              confirm: "Move everything",
            });
            if (!ok) return;
            run("withdraw", async () => {
              for (const h of v.holdings) if (h.balance > 0n) await withdrawAll(net, actor.wallet!, v.address, h.token);
              if (v.cash > 0n) await withdrawAll(net, actor.wallet!, v.address, net.usd!);
            });
          }}
        >
          Withdraw everything
        </Button>
        {net.key === "demo" && (
          <Button
            variant="ghost"
            onClick={async () => {
              const ok = await ask({
                title: "Start the demo again?",
                body: "This browser forgets its demo wallet and makes a new one with a fresh sandbox. The old play money stays on testnet.",
                confirm: "Start again",
                danger: true,
              });
              if (ok) { forgetDemo(); location.reload(); }
            }}
          >
            Reset demo
          </Button>
        )}
      </div>
    </Card>
  );
}
