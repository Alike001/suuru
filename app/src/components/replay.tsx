"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card } from "./ui";

type Replay = {
  fridayClose: number;
  window: [number, number];
  trades: number;
  series: [number, number][];
  low: [number, number];
  normalStop: { pct: number; price: number; firedAt: number; soldAt: number };
  reopen: [number, number][];
  source: string;
};

const PAD = { l: 44, r: 14, t: 20, b: 34 };
const fmtT = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" });

/** The real 20–22 Nov 2026 weekend on Robinhood Chain, replayed: a normal stop-loss vs. Suuru. */
export function WeekendReplay() {
  const [d, setD] = useState<Replay | null>(null);
  const [p, setP] = useState(0); // 0..1 progress
  const [playing, setPlaying] = useState(false);
  const raf = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(900);
  const H = W < 560 ? 260 : 300;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [d]);

  useEffect(() => {
    fetch("/replay/nvda-2026-11-20.json").then((r) => r.json()).then(setD).catch(() => {});
  }, []);

  const geo = useMemo(() => {
    if (!d) return null;
    const t0 = d.window[0];
    const t1 = d.reopen[d.reopen.length - 1][0];
    const all = [...d.series.map((x) => x[1]), ...d.reopen.map((x) => x[1]), d.fridayClose];
    const lo = Math.floor(Math.min(...all) - 1);
    const hi = Math.ceil(Math.max(...all) + 1);
    const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    return { t0, t1, lo, hi, x, y };
  }, [d, W, H]);

  const play = () => {
    if (!d) return;
    setPlaying(true);
    const start = performance.now() - p * 14000;
    const step = (now: number) => {
      const q = Math.min(1, (now - start) / 14000);
      setP(q);
      if (q < 1) raf.current = requestAnimationFrame(step);
      else setPlaying(false);
    };
    raf.current = requestAnimationFrame(step);
  };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);

  if (!d || !geo) return <Card className="h-[420px] p-6"><div className="skeleton h-full" /></Card>;
  const { x, y, t0, t1 } = geo;
  const now = t0 + p * (t1 - t0);
  const traded = d.series.filter((s) => s[0] <= now);
  const path = traded.map((s, i) => `${i ? "L" : "M"}${x(s[0]).toFixed(1)},${y(s[1]).toFixed(1)}`).join(" ");
  const closeT = d.window[1];
  const realPts: [number, number][] = [[t0, d.fridayClose], [closeT, d.fridayClose], ...d.reopen];
  const realPath = realPts.filter((s) => s[0] <= now).map((s, i) => `${i ? "L" : "M"}${x(s[0]).toFixed(1)},${y(s[1]).toFixed(1)}`).join(" ");
  const last = traded[traded.length - 1];
  const stopFired = now >= d.normalStop.firedAt;
  const reopened = now >= closeT;
  const monday = d.reopen[d.reopen.length - 1];
  const done = p >= 1;
  const phase = !stopFired
    ? "Friday night: the market just closed at $130.00. The token keeps trading."
    : !reopened
      ? `A normal ${d.normalStop.pct}% stop-loss sold at $${d.normalStop.soldAt} (${fmtT(d.normalStop.firedAt)}). Suuru waits: the fall is about 2%, its weekend rule needs 15% lasting 30 minutes.`
      : !done
        ? `Sunday 8 pm: the real market reopens at $${d.reopen[0][1]}, above Friday's close. The weekend dip was not real.`
        : `Monday ${fmtT(monday[0]).split(" ").slice(1).join(" ")}: NVDA $${monday[1]}. The normal stop-loss sold at $${d.normalStop.soldAt}; Suuru held.`;

  return (
    <Card className="p-6 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <div className="text-[13px] text-ink-3">A real weekend, replayed · NVDA · 20–22 Nov 2026</div>
          <h3 className="serif mt-1 text-[30px] leading-tight">What a normal stop-loss did, and what Suuru would have done</h3>
        </div>
        <Button onClick={() => (done ? (setP(0), setTimeout(play, 50)) : play())} disabled={playing}>
          {done ? "Replay" : p > 0 ? "Resume" : "Play the weekend"}
        </Button>
      </div>

      <div ref={box} className="mt-6 w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label="NVDA token price over the weekend vs the frozen real price">
        {[geo.lo, (geo.lo + geo.hi) / 2, geo.hi].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--hairline)" />
            <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)" className="num">${v.toFixed(0)}</text>
          </g>
        ))}
        <rect x={x(t0)} y={PAD.t} width={x(closeT) - x(t0)} height={H - PAD.t - PAD.b} fill="var(--reactive)" opacity="0.05" />
        <text x={x(t0) + 8} y={H - 12} fontSize="11" fill="var(--text-3)">{W < 560 ? "Market closed" : "Market closed: Fri 8 pm → Sun 8 pm (New York)"}</text>
        <text x={W < 400 ? W - PAD.r : x(closeT) + 8} y={H - 12} fontSize="11" textAnchor={W < 400 ? "end" : "start"} fill="var(--text-3)">Reopened</text>
        <path d={realPath} fill="none" stroke="var(--truth)" strokeWidth="2" strokeDasharray="6 5" />
        <path d={path} fill="none" stroke="var(--text)" strokeWidth="1.4" opacity="0.85" />
        {stopFired && (
          <g>
            <circle cx={x(d.normalStop.firedAt)} cy={y(d.normalStop.soldAt)} r="6" fill="var(--loss)" />
            <text x={x(d.normalStop.firedAt) + 10} y={y(d.normalStop.soldAt) + 18} fontSize="12" fill="var(--loss)">normal stop-loss sold ${d.normalStop.soldAt}</text>
          </g>
        )}
        {last && !done && <circle cx={x(last[0])} cy={y(last[1])} r="4" fill="var(--accent)" />}
        {done && (
          <g>
            <circle cx={x(monday[0])} cy={y(monday[1])} r="6" fill="var(--truth)" />
            <text x={x(monday[0]) - 10} y={y(monday[1]) + 4} fontSize="12" textAnchor="end" fill="var(--truth)">Mon ${monday[1]}</text>
          </g>
        )}
      </svg>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-ink-2">
        <span><span className="mr-1.5 inline-block h-[2px] w-5 bg-ink align-middle" />Token price on Robinhood Chain ({d.trades.toLocaleString()} real trades)</span>
        <span><span className="mr-1.5 inline-block h-[2px] w-5 border-t-2 border-dashed border-truth align-middle" />Real price (Chainlink): frozen while the market is closed</span>
      </div>
      <p className="mt-5 min-h-[48px] text-[16px] leading-relaxed">{phase}</p>
      <p className="mt-3 text-[12px] text-ink-3">Source: {d.source}. Times in New York.</p>
    </Card>
  );
}
