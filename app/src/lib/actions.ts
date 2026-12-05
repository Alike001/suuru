import { createWalletClient, fallback, http, parseEther, type Address, type WalletClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { factoryAbi, kitAbi, stageAbi, tokenAbi, vaultAbi } from "@/abi";
import type { Network } from "@/config/networks";
import { CALLBACK_PROXY, originClient, proxyDepositAbi } from "./chain";

// ------------------------------------------------------------------------------------ the demo wallet
// A throwaway key kept in this browser only. Testnet play money: never send it anything real.
const KEY = "suuru.demo.key";

export function demoKey(create = false): `0x${string}` | null {
  try {
    const k = localStorage.getItem(KEY) as `0x${string}` | null;
    if (k) return k;
    if (!create) return null;
    const n = generatePrivateKey();
    localStorage.setItem(KEY, n);
    window.dispatchEvent(new Event("suuru-demo")); // tell the app a demo wallet now exists
    return n;
  } catch {
    return null;
  }
}

export function forgetDemo() {
  try {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event("suuru-demo"));
  } catch {}
}

export function demoWallet(net: Network): WalletClient | null {
  const k = demoKey();
  if (!k) return null;
  return createWalletClient({ account: privateKeyToAccount(k), chain: net.chain, transport: fallback(net.rpcs.map((u) => http(u))) });
}

/** Ask the Suuru worker for the demo wallet's test ETH (once per wallet, daily cap). */
export async function fundDemo(net: Network, address: Address) {
  const res = await fetch(`${net.worker}/fund`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address }),
  });
  const j = await res.json();
  if (!res.ok && !j.ok) throw new Error(j.error || "the faucet could not send right now");
  const c = originClient(net);
  for (let i = 0; i < 40; i++) {
    if ((await c.getBalance({ address })) > 0n) return j.tx as string;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("the test ETH has not arrived yet, try again in a minute");
}

// ------------------------------------------------------------------------------------ writes

async function send(net: Network, w: WalletClient, req: Parameters<WalletClient["writeContract"]>[0]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hash = await w.writeContract({ ...(req as any), account: w.account!, chain: net.chain });
  const r = await originClient(net).waitForTransactionReceipt({ hash, timeout: 90_000 });
  if (r.status !== "success") throw new Error("the transaction reverted");
  return hash;
}

export const demoBegin = (net: Network, w: WalletClient) =>
  send(net, w, { address: net.stage!, abi: stageAbi, functionName: "begin", args: [], gas: 12_000_000n } as never);

export const demoFinish = (net: Network, w: WalletClient) =>
  send(net, w, {
    address: net.stage!,
    abi: stageAbi,
    functionName: "finish",
    // 0.003 ETH buys the watcher 0.3 lREACT through Reactive's faucet: a floor, so it never starts at zero even if the
    // sponsor pot is empty (problem #23). The launcher's sponsored birth fuel comes on top. 0.001 for callbacks.
    args: [parseEther("0.003"), parseEther("0.001")],
    value: parseEther("0.006"),
    gas: 9_000_000n,
  } as never);

export async function sandboxOf(net: Network, owner: Address): Promise<Address | null> {
  if (!net.stage) return null;
  const k = await originClient(net).readContract({ address: net.stage, abi: stageAbi, functionName: "sandboxOf", args: [owner] });
  return k === "0x0000000000000000000000000000000000000000" ? null : k;
}

/** Demo scenario: move your own sandbox stock to `price8` (8-decimal dollars). */
export const moveSandbox = (net: Network, w: WalletClient, kit: Address, i: number, price8: bigint) =>
  send(net, w, { address: kit, abi: kitAbi, functionName: "move", args: [BigInt(i), price8], gas: 600_000n } as never);

/** Demo scenario: move your sandbox stock's REAL price (its Chainlink-style feed), as the real market would. */
export const setSandboxReal = (net: Network, w: WalletClient, kit: Address, i: number, price8: bigint) =>
  send(net, w, { address: kit, abi: kitAbi, functionName: "setReal", args: [BigInt(i), price8, BigInt(Math.floor(Date.now() / 1000))], gas: 300_000n } as never);

export const claimKit = (net: Network, w: WalletClient) =>
  send(net, w, { address: net.kit!, abi: kitAbi, functionName: "claim", args: [], gas: 1_000_000n } as never);

export const DEFAULT_RULES = {
  driftBps: 500, stopOpenBps: 800, stopClosedBps: 1500, patience: 1800, squeezeBps: 2000, squeezeSellBps: 2500,
  buyBack: true, slippageBps: 100, perActionCap: 1_000_000_000n, perDayCap: 3_000_000_000n, cooldown: 600,
};

export const startVault = (net: Network, w: WalletClient, picks: number[], targets: number[], callbackWei: bigint, tankWei: bigint) =>
  send(net, w, {
    address: net.factory!,
    abi: factoryAbi,
    functionName: "start",
    args: [picks, targets, DEFAULT_RULES, 0n, callbackWei],
    value: callbackWei + tankWei,
    gas: 2_500_000n,
  } as never);

export const deposit = (net: Network, w: WalletClient, token: Address, vault: Address, amount: bigint) =>
  send(net, w, { address: token, abi: tokenAbi, functionName: "transfer", args: [vault, amount] } as never);

export const setAgent = (net: Network, w: WalletClient, vault: Address, agent: Address) =>
  send(net, w, { address: vault, abi: vaultAbi, functionName: "setAgent", args: [agent] } as never);

export const rearm = (net: Network, w: WalletClient, vault: Address, i: number) =>
  send(net, w, { address: vault, abi: vaultAbi, functionName: "rearm", args: [BigInt(i)] } as never);

export const setPaused = (net: Network, w: WalletClient, vault: Address, on: boolean) =>
  send(net, w, { address: vault, abi: vaultAbi, functionName: "setPaused", args: [on] } as never);

export const withdrawAll = (net: Network, w: WalletClient, vault: Address, token: Address) =>
  send(net, w, { address: vault, abi: vaultAbi, functionName: "withdraw", args: [token, 2n ** 256n - 1n] } as never);

/** The vault's address before it exists (CREATE2): funds can arrive first, so the vault is born full. */
export async function predictVault(net: Network, owner: Address): Promise<Address> {
  return originClient(net).readContract({ address: net.factory!, abi: factoryAbi, functionName: "predictVault", args: [owner] });
}

export const setRules = (net: Network, w: WalletClient, vault: Address, r: typeof DEFAULT_RULES) =>
  send(net, w, { address: vault, abi: vaultAbi, functionName: "setRules", args: [r] } as never);

/** Ask the wallet to show a token by name (EIP-747). Returns false if the wallet declines. */
export async function watchToken(w: WalletClient, address: Address, symbol: string, decimals: number) {
  try {
    return await w.watchAsset({ type: "ERC20", options: { address, symbol: symbol.slice(0, 11), decimals } });
  } catch {
    return false;
  }
}

/** Turn a wallet or chain error into one plain sentence. */
export function friendly(e: unknown): string {
  const any = e as { code?: number; shortMessage?: string; message?: string; cause?: { code?: number } };
  const text = `${any?.shortMessage ?? ""} ${any?.message ?? String(e)}`;
  if (any?.code === 4001 || any?.cause?.code === 4001 || /reject|denied|declined|cancel/i.test(text))
    return "You declined in your wallet. Nothing was lost: press the button again to continue.";
  if (/insufficient funds|exceeds the balance|gas required exceeds/i.test(text))
    return "Not enough ETH for gas in this wallet right now (the test network's gas price may have spiked). On testnet, use “Get test ETH for gas”; in the demo, start over with a fresh wallet.";
  if (/chain mismatch|does not match the target chain|switch/i.test(text)) return "Your wallet is on another network: switch it, then try again.";
  if (/timeout|timed out|fetch failed|network error|429/i.test(text)) return "The network was slow to answer. Please try again in a moment.";
  if (/unknown rpc error/i.test(text)) return "Your wallet did not complete the request. Nothing was lost: try again.";
  return (any?.shortMessage ?? any?.message ?? String(e)).split("\n")[0];
}

/** Add ETH to the vault's delivery fuel at the callback proxy (anyone may; the vault pays its own deliveries from it). */
export const topUpDelivery = (net: Network, w: WalletClient, vault: Address, wei: bigint) =>
  send(net, w, { address: CALLBACK_PROXY, abi: proxyDepositAbi, functionName: "depositTo", args: [vault], value: wei, gas: 200_000n } as never);

/** Change the share each stock should hold (basis points, the rest stays cash). Owner only. */
export const setTargets = (net: Network, w: WalletClient, vault: Address, bps: number[]) =>
  send(net, w, { address: vault, abi: vaultAbi, functionName: "setTargets", args: [bps] } as never);
