"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { marketState, nextChange, type MarketState } from "@/lib/clock";

type Mood = { market: MarketState; next: { at: number; to: MarketState }; now: number; override: "auto" | "day" | "night"; setOverride: (o: "auto" | "day" | "night") => void };
const Ctx = createContext<Mood | null>(null);

/** The look follows the real market clock: day while it is open, night while it sleeps. */
export function MoodProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(0); // 0 until mounted: the static page must not bake in the build time
  useEffect(() => setNow(Math.floor(Date.now() / 1000)), []);
  const [override, setOverrideState] = useState<"auto" | "day" | "night">("auto");
  useEffect(() => {
    try {
      const q = new URLSearchParams(location.search).get("mood");
      if (q === "day" || q === "night") localStorage.setItem("suuru.mood", q);
      const o = localStorage.getItem("suuru.mood");
      if (o === "day" || o === "night") setOverrideState(o);
    } catch {}
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  const market = marketState(now || 1795012200); // before mount: a neutral weekday morning (no countdown shown)
  const mood = override === "auto" ? (market === "OPEN" ? "day" : "night") : override;
  useEffect(() => {
    document.documentElement.dataset.mood = mood;
  }, [mood]);
  const setOverride = (o: "auto" | "day" | "night") => {
    setOverrideState(o);
    try {
      localStorage.setItem("suuru.mood", o);
    } catch {}
  };
  return <Ctx.Provider value={{ market, next: nextChange(now), now, override, setOverride }}>{children}</Ctx.Provider>;
}

export function useMood() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMood outside MoodProvider");
  return c;
}
