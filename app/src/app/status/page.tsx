"use client";

import { useEffect, useState } from "react";
import { formatEther, isAddress, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Card, Pill, Skeleton, ago, price } from "@/components/ui";
import { useNetwork } from "@/components/network";
import { NETWORKS } from "@/config/networks";
import { explorer, readHeartbeats, readLauncher, vaultOf } from "@/lib/chain";
import { demoKey } from "@/lib/actions";

type Mirror = { at: string; report: { sym: string; robinhood: { traded: number; real: number }; testnet: { traded: number }; needs: { pool: boolean; real: boolean } }[] };

export default function Status() {
  const { net } = useNetwork();
  const n = net.live ? net : NETWORKS.testnet;
  const [mirror, setMirror] = useState<Mirror | null>(null);
  const [mErr, setMErr] = useState(false);
  const [launcher, setLauncher] = useState<Awaited<ReturnType<typeof readLauncher>> | null>(null);
  const [vault, setVault] = useState("");
  const [beats, setBeats] = useState<number[] | null>(null);

  useEffect(() => {
    fetch(`${NETWORKS.testnet.worker}/status`).then((r) => r.json()).then(setMirror).catch(() => setMErr(true));
    readLauncher(n).then(setLauncher).catch(() => {});
    const k = demoKey();
    if (k) vaultOf(NETWORKS.demo, privateKeyToAccount(k).address).then((v) => v && setVault(v));
  }, [n]);

  useEffect(() => {
    if (!isAddress(vault)) return;
    setBeats(null);
    readHeartbeats(n, vault as Address).then(setBeats).catch(() => setBeats([]));
  }, [vault, n]);

  const now = Date.now() / 1000;
  const slots = Array.from({ length: 72 }, (_, i) => now - (72 - i) * 1200); // 72 x 20 min = 24 h
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-10">
      <h1 className="serif text-[44px]">Status</h1>
      {!net.live && <p className="text-ink-2">Mainnet is not deployed yet; showing testnet.</p>}

      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Real-price mirror (testnet)</h2>
          <Pill tone={mErr ? "loss" : "truth"}>{mErr ? "unreachable" : "running every minute"}</Pill>
        </div>
        <p className="mt-1 text-[13px] text-ink-2">A Cloudflare worker copies Robinhood Chain mainnet prices into the testnet stocks, one transaction a minute at most.</p>
        <div className="mt-3 grid gap-2 md:grid-cols-5">
          {!mirror && !mErr && [0, 1, 2, 3, 4].map((k) => <Skeleton key={k} className="h-16" />)}
          {mirror?.report.map((r) => {
            const gap = Math.abs(r.testnet.traded - r.robinhood.traded) / r.robinhood.traded;
            return (
              <div key={r.sym} className="rounded-[8px] border border-border p-3">
                <div className="flex items-center justify-between"><span className="font-medium">{r.sym}</span><span className={gap < 0.003 ? "text-truth" : "text-gap"}>●</span></div>
                <div className="num text-[12px] text-ink-2">Robinhood {price(r.robinhood.traded)}</div>
                <div className="num text-[12px] text-ink-2">Testnet {price(r.testnet.traded)}</div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Launcher on {n.reactive.name}</h2>
          {launcher && <Pill tone={Number(formatEther(launcher.pot)) < 10 ? "loss" : "truth"}>{Number(formatEther(launcher.pot)) < 10 ? "sponsor pot low" : "sponsor pot healthy"}</Pill>}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px] md:grid-cols-4">
          <dt className="text-ink-3">Watchers born</dt><dd className="num">{launcher ? String(launcher.launched) : "…"}</dd>
          <dt className="text-ink-3">Sponsor pot</dt><dd className="num">{launcher ? `${Number(formatEther(launcher.pot)).toFixed(2)} ${n.reactive.nativeCurrency.symbol}` : "…"}</dd>
          <dt className="text-ink-3">Birth fuel</dt><dd className="num">{launcher ? formatEther(launcher.birth) : "…"}</dd>
          <dt className="text-ink-3">Daily top-up</dt><dd className="num">{launcher ? formatEther(launcher.topUp) : "…"}</dd>
        </dl>
      </Card>

      <Card className="p-5">
        <h2 className="font-medium">Heartbeat · last 24 hours</h2>
        <p className="mt-1 text-[13px] text-ink-2">Each bar is 20 minutes. Green: your watcher&apos;s timer reached the vault. Red: nothing arrived.</p>
        <input value={vault} onChange={(e) => setVault(e.target.value)} placeholder="Vault address" className="num mt-3 h-10 w-full rounded-[6px] border border-border bg-raised px-3 text-[13px]" />
        {isAddress(vault) && (
          <div className="mt-4">
            {beats === null ? <Skeleton className="h-10" /> : (
              <>
                <div className="flex h-10 gap-[2px]">
                  {slots.map((s) => {
                    const hit = beats.some((b) => b >= s && b < s + 1200);
                    return <div key={s} className="flex-1 rounded-[2px]" style={{ background: hit ? "var(--truth)" : beats.length && s > beats[0] ? "var(--loss)" : "var(--hairline)" }} title={new Date(s * 1000).toLocaleString()} />;
                  })}
                </div>
                <div className="mt-2 text-[12px] text-ink-3">{beats.length} heartbeats found · last {beats.length ? ago(beats[beats.length - 1]) : "none yet"}</div>
              </>
            )}
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="font-medium">Contracts ({n.label})</h2>
        <ul className="num mt-3 space-y-1.5 text-[13px]">
          {[["Factory", n.factory, false], ["Demo stage", n.stage, false], ["Test kit", n.kit, false], ["Launcher", n.launcher, true]].filter(([, a]) => a).map(([k, a, r]) => (
            <li key={k as string} className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-3">
              <span className="text-ink-3">{k as string}</span>
              <a className="break-all underline decoration-dotted" target="_blank" rel="noreferrer" href={r ? explorer.raddr(n, a as string) : explorer.addr(n, a as string)}>{a as string}</a>
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
