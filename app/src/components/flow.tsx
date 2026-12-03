"use client";

import { useEffect, useState } from "react";
import { Card } from "./ui";

const STEPS = [
  {
    at: "0.0 s",
    where: "Base Sepolia",
    title: "A trade happens",
    text: "A trade moves the NVDA pool to $137.98. The real price is $153.31. That is a 10% fall.",
  },
  {
    at: "≈ 1 s",
    where: "Reactive Network",
    title: "Your watcher decides",
    text: "Your own reactive contract hears the trade, checks the market clock (open) and your rules: a stop-loss. It calls your vault.",
  },
  {
    at: "1.6 s",
    where: "Base Sepolia",
    title: "Your vault checks again, then acts",
    text: "The vault re-reads the price itself, applies your caps and slippage limit, and sells 1.30 NVDA for $179.89.",
  },
];

/** The three hops of every Suuru action, animated, with the timings of a real testnet run. */
export function HowItWorksFlow() {
  const [k, setK] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setK((x) => (x + 1) % 4), 2200);
    return () => clearInterval(id);
  }, []);
  return (
    <Card className="p-6 md:p-10">
      <div className="text-[13px] text-ink-3">How every action works · a real run on testnet (Base Sepolia + Reactive Lasna)</div>
      <h3 className="serif mt-1 text-[30px] leading-tight">From a trade to your vault in under two seconds</h3>
      <div className="relative mt-10 grid gap-8 md:grid-cols-3 md:gap-6">
        <div className="absolute left-[16%] right-[16%] top-[22px] hidden h-[2px] bg-hairline md:block">
          <div className="h-[2px] bg-accent transition-all duration-700 ease-out" style={{ width: k === 0 ? "0%" : k === 1 ? "50%" : "100%" }} />
        </div>
        {STEPS.map((s, i) => {
          const on = k >= i + 1 || (k === 0 && i === 0) || (k === 3 && true);
          const active = k === i + 1 || (k === 0 && i === 0);
          return (
            <div key={s.title} className="relative text-center md:px-2">
              <div
                className={`mx-auto flex size-11 items-center justify-center rounded-full border-2 text-[14px] font-medium transition-all duration-500 ${active ? "land" : ""}`}
                style={{
                  borderColor: on ? (i === 1 ? "var(--reactive)" : "var(--accent)") : "var(--border)",
                  background: "var(--raised)",
                  color: on ? "var(--text)" : "var(--text-3)",
                }}
              >
                {i + 1}
              </div>
              <div className="num mt-4 text-[13px]" style={{ color: i === 1 ? "var(--reactive)" : "var(--accent)" }}>
                {s.at} · {s.where}
              </div>
              <div className="mt-1 font-medium">{s.title}</div>
              <p className="mx-auto mt-2 max-w-xs text-[14px] leading-relaxed text-ink-2">{s.text}</p>
            </div>
          );
        })}
      </div>
      <p className="mx-auto mt-10 max-w-2xl text-center text-[14px] text-ink-3">
        On mainnet the same steps run on Robinhood Chain and Reactive Network. No server, no bot, no key that can move your money. The watching is a contract on Reactive Network, and only your own watcher can
        call your vault.
      </p>
    </Card>
  );
}
