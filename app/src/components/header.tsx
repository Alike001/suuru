"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAppKit, useAppKitAccount } from "@reown/appkit/react";
import { useMood } from "./mood";
import { useNetwork } from "./network";
import { NETWORKS, type NetworkKey } from "@/config/networks";
import { short } from "./ui";

export function MarketPill() {
  const { market, next, now } = useMood();
  if (!now) return <span className="inline-flex h-8 w-44 rounded-full border border-border bg-raised" aria-hidden />;
  const left = next.at - now;
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const label = market === "OPEN" ? "Market open" : market === "EXTENDED" ? "After hours" : "Market closed";
  const verb = next.to === "OPEN" ? "opens" : next.to === "CLOSED" ? "closes" : market === "OPEN" ? "closes" : "after hours";
  return (
    <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-raised px-3 h-8 text-[13px]" title="US stock market, New York time, NYSE holidays included">
      <span aria-hidden>{market === "OPEN" ? "☀" : "☾"}</span>
      <span className="font-medium">{label}</span>
      <span className="text-ink-3 num whitespace-nowrap">
        {verb}<span className="hidden sm:inline"> in</span>{" "} {h > 0 ? `${h}h ` : ""}
        {m}m
      </span>
    </span>
  );
}

export function NetworkSwitch() {
  const { net, setNet } = useNetwork();
  const path = usePathname();
  const router = useRouter();
  return (
    <div role="tablist" aria-label="Network" className="inline-flex rounded-[8px] border border-border bg-raised p-0.5">
      {(Object.keys(NETWORKS) as NetworkKey[]).map((k) => (
        <button
          key={k}
          role="tab"
          aria-selected={net.key === k}
          onClick={() => {
            setNet(k);
            // on the home page or the docs, choosing a network means "take me there"
            if (!path?.startsWith("/app") && !path?.startsWith("/status")) router.push("/app/");
          }}
          className={`h-7 rounded-[6px] px-3 text-[13px] transition-colors ${net.key === k ? "bg-accent text-accent-ink font-medium" : "text-ink-2 hover:text-ink"}`}
        >
          {NETWORKS[k].label}
        </button>
      ))}
    </div>
  );
}

function Connect() {
  const { open } = useAppKit();
  const { address, isConnected } = useAppKitAccount();
  const { net } = useNetwork();
  if (net.key === "demo") return null;
  return (
    <button onClick={() => open()} className="h-8 rounded-[6px] border border-border bg-raised px-3 text-[13px] hover:bg-surface">
      {isConnected ? short(address) : "Connect wallet"}
    </button>
  );
}

export function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-hairline bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="flex items-center gap-2">
          <img src="/icon.svg" alt="" className="size-6 rounded-[6px]" />
          <span className="serif text-[22px] leading-none">Suuru</span>
        </Link>
        <nav className="ml-4 hidden items-center gap-1 text-[14px] text-ink-2 md:flex">
          <Link className="rounded-[6px] px-2 py-1 hover:text-ink" href="/app/">App</Link>
          <Link className="rounded-[6px] px-2 py-1 hover:text-ink" href="/status/">Status</Link>
          <Link className="rounded-[6px] px-2 py-1 hover:text-ink" href="/docs/">Docs</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden md:inline-flex">
            <MarketPill />
          </span>
          <NetworkSwitch />
          <span className="hidden md:inline-flex">
            <Connect />
          </span>
        </div>
      </div>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-1 gap-y-2 px-4 pb-2 text-[14px] text-ink-2 md:hidden">
        <Link className="rounded-[6px] px-2 py-1 hover:text-ink" href="/app/">App</Link>
        <Link className="rounded-[6px] px-2 py-1 hover:text-ink" href="/status/">Status</Link>
        <Link className="rounded-[6px] px-2 py-1 hover:text-ink" href="/docs/">Docs</Link>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Connect />
          <MarketPill />
        </span>
      </div>
    </header>
  );
}
