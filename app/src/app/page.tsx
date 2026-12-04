"use client";

import Link from "next/link";
import { useNetwork } from "@/components/network";
import type { NetworkKey } from "@/config/networks";
import { useEffect, useState } from "react";
import { Card, Pill, Skeleton } from "@/components/ui";
import { TruthMeter } from "@/components/signature";
import { MarketPill } from "@/components/header";
import { WeekendReplay } from "@/components/replay";
import { HowItWorksFlow } from "@/components/flow";
import { useMood } from "@/components/mood";
import { NAMES, NETWORKS } from "@/config/networks";

type Row = { sym: string; robinhood: { traded: number; real: number; realAt: number } };

function LiveRobinhood() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);
  const { market } = useMood();
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(`${NETWORKS.testnet.worker}/status`)
        .then((r) => r.json())
        .then((j) => !stop && (setRows(j.report), setErr(false)))
        .catch(() => !stop && setErr(true));
    load();
    const id = setInterval(load, 30_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);
  return (
    <Card className="p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div>
          <div className="text-[13px] text-ink-3">Live from Robinhood Chain mainnet</div>
          <div className="font-medium">Is this price real right now?</div>
        </div>
        <MarketPill />
      </div>
      <div className="mt-2 divide-y divide-hairline">
        {err && <div className="py-6 text-[14px] text-ink-2">Could not reach the price feed. Retrying every 30 s.</div>}
        {!rows && !err && [0, 1, 2, 3, 4].map((k) => <Skeleton key={k} className="my-4 h-9" />)}
        {rows?.map((r) => (
          <TruthMeter key={r.sym} symbol={r.sym} name={NAMES[r.sym]} traded={r.robinhood.traded} real={r.robinhood.real} realAt={r.robinhood.realAt} closed={market === "CLOSED"} />
        ))}
      </div>
      <div className="mt-2 text-[12px] text-ink-3">
        Traded = the stock token&apos;s real Uniswap pool. Real = its Chainlink price, which follows the real market and goes quiet when it closes.
      </div>
    </Card>
  );
}

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-4">
      <section className="grid gap-12 py-16 md:grid-cols-[1.05fr_1fr] md:py-24">
        <div>
          <Pill tone="accent">Built on Reactive Network · Robinhood Chain</Pill>
          <h1 className="serif mt-5 text-[44px] leading-[1.02] md:text-[64px]">
            Patience for your stock tokens <em>while Wall Street sleeps.</em>
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">
            Stock tokens trade every hour of every day. The real market does not. When it is closed, prices drift on thin
            trading and a normal stop-loss sells you at a fake low. Suuru keeps your rules running at night and over
            weekends, and asks one question before it touches your money: <span className="text-ink">is this price real right now?</span>
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <OpenApp />
            <Link href="/docs/" className="inline-flex h-11 items-center rounded-[6px] border border-border bg-raised px-5 hover:bg-surface">
              How it works
            </Link>
          </div>
          <p className="mt-3 text-[13px] text-ink-3">
            The demo gives you a wallet with play money and your own sandbox stocks. Crash one and watch Suuru react in about a second.
          </p>
          <p className="serif mt-10 text-[20px] italic text-ink-2">&ldquo;Sùúrù ni baba ìwà&rdquo;: patience is the father of good character. A Yoruba proverb.</p>
        </div>
        <LiveRobinhood />
      </section>

      <section className="border-t border-hairline py-20 md:py-28">
        <h2 className="serif text-[40px] leading-tight">The problem, in numbers</h2>
        <p className="mt-3 max-w-2xl text-[16px] text-ink-2">Stock tokens never close. The market they follow does. These are real, sourced numbers.</p>
        <div className="mt-12 grid gap-10 md:grid-cols-3">
        {[
          ["59%", "of stock-token trading on Robinhood Chain happened outside US market hours, $532M of it on weekends (24 Sep – 23 Oct 2026).", "Crypto Briefing, 25 Oct 2026"],
          ["$166.86", "is what the AMC token traded at over a weekend, while real AMC shares had closed Friday at $2.59. It crashed back on Monday.", "Bankless, 3 Sep 2026"],
          ["0 updates", "from the NVDA, AAPL, TSLA and SPY price feeds over the 20–22 Nov weekend, while one NVDA pool traded $3.1M up to 4.4% away.", "Measured on Robinhood Chain by Suuru"],
        ].map(([big, text, src]) => (
          <div key={big} className="py-2">
            <div className="serif text-[52px] leading-none">{big}</div>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-2">{text}</p>
            <p className="mt-3 text-[12px] text-ink-3">{src}</p>
          </div>
        ))}
        </div>
      </section>

      <section className="border-t border-hairline py-20 md:py-28">
        <WeekendReplay />
      </section>

      <section className="border-t border-hairline py-20 md:py-28">
        <HowItWorksFlow />
      </section>

      <section className="border-t border-hairline py-20 md:py-28">
        <h2 className="serif text-[40px]">What Suuru does for you</h2>
        <div className="mt-12 grid gap-x-16 gap-y-12 md:grid-cols-2">
          {[
            ["Ignores fake weekend crashes", "While the market is closed, a dip must be deep and must last 30 minutes before Suuru sells. A crash in one thin pool, with Chainlink's 24/7 price not following, is held back."],
            ["Sells into weekend squeezes", "If your token trades far above the real price while the market sleeps, Suuru sells a part to the people overpaying, and buys it back at Monday's real price."],
            ["Keeps you on plan", "Your target mix, rebalanced only when a holding drifts past your band, with caps per action and per day."],
            ["Messages you on Telegram", "Set it and forget it: @SuuruAlertBot tells you when Suuru sells, holds back a fake crash, or sends the weekend report. Read-only."],
            ["Puts your trading bot on a leash", "Let a bot or AI agent trade your vault. Too many trades or too much lost, and Reactive freezes it in seconds."],
            ["Never needs you to hold REACT", "One transaction starts your vault and your own watcher on Reactive Network. Its fuel is sponsored."],
            ["Tells you what it did", "Every action shows its full trail: the trade it saw, the decision on Reactive, the vault's transaction, and how many seconds it took. And a Monday report: your result vs. simply holding."],
          ].map(([h, p]) => (
            <div key={h}>
              <div className="text-[18px] font-medium">{h}</div>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{p}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-hairline py-20 md:py-28">
        <h2 className="serif text-[40px]">Three ways to try it</h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            ["demo", "Demo", "No wallet, nothing to install. We make you a demo wallet with play money and your own sandbox stocks. Crash one and watch Suuru react.", "Start the demo", "/app/"],
            ["testnet", "Testnet", "Your own wallet on Base Sepolia. Test stocks follow real Robinhood Chain prices every minute, and freeze when the real ones do.", "Use testnet", "/app/"],
            ["mainnet", "Mainnet", "Live on Robinhood Chain and Reactive Network mainnet: real stock tokens and USDG, your own wallet. Not audited: small amounts only.", "Use mainnet", "/app/"],
          ].map(([k, t, d, cta, href], i) => (
            <Card key={t} className="flex flex-col p-5 sm:p-7">
              <div className="num text-[13px] text-ink-3">0{i + 1}</div>
              <div className="serif mt-2 text-[30px]">{t}</div>
              <p className="mt-3 flex-1 text-[15px] leading-relaxed text-ink-2">{d}</p>
              <WayLink k={k as NetworkKey} href={href}>{cta} →</WayLink>
            </Card>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline py-10 text-[13px] text-ink-3">
        <span>Suuru · an independent project for the Reactive Omni Buildathon. Not affiliated with Robinhood. Testnet uses play money.</span>
        <span className="flex gap-4">
          <Link href="/status/" className="hover:text-ink">Status</Link>
          <Link href="/docs/" className="hover:text-ink">Docs</Link>
        </span>
      </footer>
    </main>
  );
}

function OpenApp() {
  const { net, setNet } = useNetwork();
  const demo = net.key === "demo";
  return (
    <>
      <Link href="/app/" className="inline-flex h-11 items-center rounded-[6px] bg-accent px-5 font-medium text-accent-ink hover:brightness-105">
        {demo ? "Try it now, no wallet needed" : `Open my ${net.label.toLowerCase()} dashboard`}
      </Link>
      {!demo && (
        <Link href="/app/" onClick={() => setNet("demo")} className="inline-flex h-11 items-center rounded-[6px] border border-border bg-raised px-5 hover:bg-surface">
          Try the demo, no wallet
        </Link>
      )}
    </>
  );
}

function WayLink({ k, href, children }: { k: NetworkKey; href: string; children: React.ReactNode }) {
  const { setNet } = useNetwork();
  return (
    <Link href={href} onClick={() => setNet(k)} className="mt-6 inline-flex h-10 w-fit items-center rounded-[6px] border border-border bg-raised px-4 text-[14px] hover:bg-surface">
      {children}
    </Link>
  );
}
