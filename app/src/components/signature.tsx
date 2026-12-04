"use client";

import { Card, Pill, ago, price, short } from "./ui";
import type { Trail } from "@/lib/chain";
import { explorer } from "@/lib/chain";
import type { Network } from "@/config/networks";

/** A fixed tick for the real price (Chainlink), a dot for the traded price, the band coloured by the gap. */
export function TruthMeter({
  symbol,
  name,
  traded,
  real,
  realAt,
  alt,
  closed,
}: {
  symbol: string;
  name?: string;
  traded: number;
  real: number;
  realAt?: number;
  alt?: number;
  closed: boolean;
}) {
  const raw = real > 0 ? ((traded - real) / real) * 100 : 0;
  const gap = Math.abs(raw) < 0.005 ? 0 : raw; // no "-0.00%"
  const abs = Math.abs(gap);
  const tone = abs < 0.5 ? "truth" : abs < 5 ? "gap" : "loss";
  const color = `var(--${tone})`;
  const span = Math.max(2, Math.min(40, abs * 1.6)); // % of half-width per side, scales with the gap
  const pos = 50 + Math.max(-48, Math.min(48, (gap / Math.max(abs, 1)) * span));
  return (
    <div className="py-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium">{symbol}</span>
          {name && <span className="text-[13px] text-ink-3">{name}</span>}
        </div>
        <div className="num flex shrink-0 items-baseline justify-between gap-2 text-[13px] sm:justify-start sm:gap-0">
          <span>
            <span className="text-ink">{price(traded)}</span>
            <span className="text-ink-3"> traded · </span>
            <span className="text-truth">{price(real)}</span>
            <span className="text-ink-3"> real</span>
            <span className="hidden text-ink-3 sm:inline"> · </span>
          </span>
          <span style={{ color }}>
            {gap >= 0 ? "+" : ""}
            {gap.toFixed(2)}%
          </span>
        </div>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-hairline" aria-label={`${symbol}: traded ${traded}, real ${real}, gap ${gap.toFixed(2)}%`}>
        <div
          className="absolute top-0 h-2 rounded-full transition-all duration-700"
          style={{ left: `${Math.min(50, pos)}%`, width: `${Math.abs(pos - 50)}%`, background: color, opacity: 0.35 }}
        />
        <div className="absolute -top-1 h-4 w-[2px] rounded bg-truth" style={{ left: "50%" }} title="Real price (Chainlink)" />
        <div
          className="absolute -top-[3px] size-3.5 rounded-full border-2 border-raised transition-all duration-700"
          style={{ left: `calc(${pos}% - 7px)`, background: color }}
          title="Traded price"
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px] text-ink-3">
        <span>{closed && realAt ? `Real price frozen since ${new Date(realAt * 1000).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : realAt ? `Real price updated ${ago(realAt)}` : ""}</span>
        {alt ? <span className="num">24/7 witness {price(alt)}</span> : null}
      </div>
    </div>
  );
}

export function TrailCard({ t, net, fresh }: { t: Trail; net: Network; fresh?: boolean }) {
  const tone = t.kind === "acted" ? "accent" : t.kind === "report" ? (t.good ? "truth" : "loss") : t.kind === "withheld" || t.kind === "skipped" ? "reactive" : "neutral";
  return (
    <Card className={`p-4 ${fresh ? "land" : ""}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="font-medium">{t.title}</div>
        <div className="flex items-center gap-2">
          {t.seconds !== undefined && <Pill tone="accent">+{t.seconds.toFixed(1)} s</Pill>}
          <Pill tone={tone}>{t.kind === "withheld" ? "held back" : t.kind === "skipped" ? "double-checked" : t.kind === "moved" ? "by you" : t.kind}</Pill>
        </div>
      </div>
      <ol className="mt-3 space-y-0">
        {t.steps.map((s, k) => (
          <li key={k} className="relative flex gap-3 pb-3 last:pb-0">
            {k < t.steps.length - 1 && <span className="absolute left-[5px] top-4 bottom-0 w-px bg-border" />}
            <span
              className="mt-1.5 size-[11px] shrink-0 rounded-full border-2"
              style={{ borderColor: s.chain === "reactive" ? "var(--reactive)" : k === t.steps.length - 1 ? "var(--accent)" : "var(--text-3)", background: "var(--raised)" }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                <span className="font-medium">{s.label}</span>
                <span className="text-ink-3">{s.chain === "reactive" ? net.reactive.name : net.chain.name}</span>
                {s.at && <span className="text-ink-3">· {ago(s.at)}</span>}
              </div>
              <div className="text-[13px] text-ink-2">{s.detail}</div>
              {s.tx && (
                <a
                  className="num text-[12px] text-ink-3 underline decoration-dotted underline-offset-2 hover:text-ink"
                  href={s.chain === "reactive" ? explorer.rtx(net, s.tx) : explorer.tx(net, s.tx)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {short(s.tx)}
                  {s.block ? ` · block ${s.block}` : ""}
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function FuelGauge({ reserves, low = 1, max = 3 }: { reserves: number; low?: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, (reserves / max) * 100));
  const tone = reserves < low ? "var(--loss)" : reserves < low * 1.5 ? "var(--gap)" : "var(--truth)";
  return (
    <div>
      <div className="h-1.5 rounded-full bg-hairline">
        <div className="h-1.5 rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: tone }} />
      </div>
    </div>
  );
}
