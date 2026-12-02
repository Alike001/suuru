"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { NETWORKS, type Network, type NetworkKey } from "@/config/networks";

const Ctx = createContext<{ net: Network; setNet: (k: NetworkKey) => void } | null>(null);

export function NetworkProvider({ children }: { children: ReactNode }) {
  const [key, setKey] = useState<NetworkKey>("demo");
  useEffect(() => {
    try {
      const k = localStorage.getItem("suuru.network") as NetworkKey | null;
      if (k && k in NETWORKS) setKey(k);
    } catch {}
  }, []);
  const setNet = (k: NetworkKey) => {
    setKey(k);
    try {
      localStorage.setItem("suuru.network", k);
    } catch {}
  };
  return <Ctx.Provider value={{ net: NETWORKS[key], setNet }}>{children}</Ctx.Provider>;
}

export function useNetwork() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useNetwork outside NetworkProvider");
  return c;
}
