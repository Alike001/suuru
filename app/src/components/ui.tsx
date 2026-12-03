"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[10px] border border-border bg-surface ${className}`}>{children}</div>;
}

export function Button({ variant = "primary", className = "", busy, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "quiet" | "ghost"; busy?: boolean }) {
  const v =
    variant === "primary"
      ? "bg-accent text-accent-ink hover:brightness-105"
      : variant === "quiet"
        ? "border border-border bg-raised text-ink hover:bg-surface"
        : "text-ink-2 hover:text-ink hover:bg-hairline";
  return (
    <button
      {...p}
      disabled={p.disabled || busy}
      className={`inline-flex items-center justify-center gap-2 rounded-[6px] px-4 h-10 text-[14px] font-medium transition-[background,filter,transform] duration-[120ms] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${v} ${className}`}
    >
      {busy && <span className="inline-block size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />}
      {children}
    </button>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "truth" | "gap" | "loss" | "reactive" | "accent" }) {
  const t = {
    neutral: "text-ink-2 border-border",
    truth: "text-truth border-truth/40",
    gap: "text-gap border-gap/40",
    loss: "text-loss border-loss/40",
    reactive: "text-reactive border-reactive/40",
    accent: "text-accent border-accent/50",
  }[tone];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 h-6 text-[12px] font-medium ${t}`}>{children}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export const usd = (units: bigint | number, dec = 6) => {
  const n = typeof units === "bigint" ? Number(units) / 10 ** dec : units;
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
export const price = (p8: bigint | number) => usd(typeof p8 === "bigint" ? Number(p8) / 1e8 : p8, 0);
export const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export function ago(t: number, now = Date.now() / 1000) {
  const s = Math.max(0, Math.round(now - t));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** A calm in-app confirmation dialog (replaces the browser's confirm()). Returns [element, ask]. */
export function useConfirm(): [ReactNode, (o: { title: string; body: ReactNode; confirm: string; danger?: boolean }) => Promise<boolean>] {
  const [state, setState] = useState<{ title: string; body: ReactNode; confirm: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!state) return;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (state.resolve(false), setState(null));
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state]);
  const ask = (o: { title: string; body: ReactNode; confirm: string; danger?: boolean }) => new Promise<boolean>((resolve) => setState({ ...o, resolve }));
  const done = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const el = state ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]" onClick={() => done(false)} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="dlg-title" onClick={(e) => e.stopPropagation()} className="land w-full max-w-md rounded-[12px] border border-border bg-surface p-7 shadow-xl">
        <h2 id="dlg-title" className="serif text-[26px] leading-tight">{state.title}</h2>
        <div className="mt-3 text-[15px] leading-relaxed text-ink-2">{state.body}</div>
        <div className="mt-7 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => done(false)}>Cancel</Button>
          <button
            ref={ref}
            onClick={() => done(true)}
            className={`h-10 rounded-[6px] px-4 text-[14px] font-medium transition-[filter] hover:brightness-105 ${state.danger ? "bg-loss text-white" : "bg-accent text-accent-ink"}`}
          >
            {state.confirm}
          </button>
        </div>
      </div>
    </div>
  ) : null;
  return [el, ask];
}
