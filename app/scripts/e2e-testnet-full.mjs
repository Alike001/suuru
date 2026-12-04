// A real person's testnet path, with a test wallet injected the way MetaMask is (EIP-1193 + EIP-6963).
import { chromium } from "playwright-core";
import { execSync } from "node:child_process";
import { createWalletClient, createPublicClient, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
const S = process.argv[2];
const URL = process.argv[3] || "http://localhost:3000";
const RPC = "https://base-sepolia-rpc.publicnode.com";
const acct = privateKeyToAccount(generatePrivateKey());
const wallet = createWalletClient({ account: acct, chain: baseSepolia, transport: http(RPC) });
const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
const t0 = Date.now();
const log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
let prompts = 0;
let approved = false; // like MetaMask: no address until the user approves a connection

const b = await chromium.launch({ executablePath: process.env.CH, args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.exposeFunction("__wallet", async (method, params) => {
  switch (method) {
    case "eth_requestAccounts":
      approved = true;
      log("wallet prompt: connect to this site -> approved");
      return [acct.address];
    case "eth_accounts":
      return approved ? [acct.address] : [];
    case "eth_chainId":
      return "0x" + baseSepolia.id.toString(16);
    case "net_version":
      return String(baseSepolia.id);
    case "wallet_switchEthereumChain":
    case "wallet_addEthereumChain":
    case "wallet_requestPermissions":
      return null;
    case "wallet_getPermissions":
      return [{ parentCapability: "eth_accounts" }];
    case "eth_sendTransaction": {
      const tx = params[0];
      prompts++;
      log(`wallet prompt #${prompts}: tx to ${tx.to} ${tx.data ? tx.data.slice(0, 10) : ""}`);
      return await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n, gas: tx.gas ? BigInt(tx.gas) : undefined });
    }
    case "personal_sign":
      return await acct.signMessage({ message: { raw: params[0] } });
    default:
      return await pub.request({ method, params });
  }
});
await ctx.addInitScript(() => {
  const listeners = {};
  const provider = {
    isMetaMask: true,
    request: ({ method, params }) => window.__wallet(method, params || []),
    on: (e, f) => ((listeners[e] = listeners[e] || []).push(f)),
    removeListener: () => {},
  };
  window.ethereum = provider;
  const info = { uuid: "5b1c2d3e-0000-4000-8000-000000000001", name: "Test Wallet", rdns: "dev.suuru.testwallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'/%3E" };
  const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
  window.addEventListener("eip6963:requestProvider", announce);
  announce();
});
const p = await ctx.newPage();
p.on("pageerror", (e) => log("PAGE ERROR " + e.message.slice(0, 200)));
await p.goto(`${URL}/app/`);
await p.getByRole("tab", { name: "Testnet" }).click();
log("Testnet tab");
await p.waitForTimeout(2000);
await p.getByRole("button", { name: "Connect wallet" }).last().click();
await p.getByText("Test Wallet").first().click({ timeout: 30000 });
log("chose Test Wallet in the connect dialog");
await p.getByRole("button", { name: /Get test ETH/ }).click({ timeout: 60000 });
await p.getByText("Test ETH arrived").waitFor({ timeout: 90000 });
log("test ETH arrived: " + (await pub.getBalance({ address: acct.address })) + " wei");
await p.getByRole("button", { name: /Get a test kit/ }).click();
await p.getByText("Your test kit is in your wallet").waitFor({ timeout: 90000 });
log("test kit claimed");
await p.screenshot({ path: `${S}/t-onboarding.png`, fullPage: true });
// ---- add SPY to the basket (so the crash below touches only this test vault's stock)
const boxes = p.locator('input[type=checkbox]');
await boxes.nth(3).check();
const spyCard = boxes.nth(3).locator("xpath=ancestor::*[contains(@class,'rounded')][1]");
await spyCard.locator("input[type=number]").fill("10");
log("basket: NVDA 40, TSLA 30, SPY 10, GME 10");
await p.getByRole("button", { name: /Start Suuru/ }).click();
await p.getByRole("heading", { name: "What Suuru did" }).waitFor({ timeout: 240000 });
log(`dashboard visible after ${prompts} wallet prompts`);
await p.waitForTimeout(6000);
log("vault value: " + (await p.locator(".serif.num").first().textContent()));
await p.screenshot({ path: `${S}/t-dashboard.png`, fullPage: true });

// ---- the real stop-loss on testnet: take the price mirror's key for a moment (owner of the kit), crash SPY for real, give it back
const cast = (a) => execSync(`PATH=$PATH:$HOME/.foundry/bin cast ${a}`, { encoding: "utf8" }).trim();
const TW = "--keystore $HOME/.reactive-testnet/throwaway --password-file $HOME/.reactive-testnet/pw";
const B = "https://sepolia.base.org";
const env = Object.fromEntries(execSync("cat ../deployments/testnet.env", { encoding: "utf8" }).trim().split("\n").map((l) => l.split("=")));
const vault = cast(`call ${env.FACTORY} "vaultOf(address)(address)" ${acct.address} --rpc-url ${B}`);
// SPY is holding 2 inside this vault (NVDA, TSLA, SPY, GME) and 3 in the kit's catalogue
const spyValue = () => {
  const out = cast(`call ${vault} "values()(uint256[])" --rpc-url ${B}`);
  const items = out.slice(1, out.lastIndexOf("]")).split(/,\s*(?=\d)/);
  return BigInt(items[2].trim().split(" ")[0]);
};
const px = cast(`call ${vault} "prices(uint256)(uint256,uint256,uint256,uint256)" 2 --rpc-url ${B}`).split("\n").map((x) => BigInt(x.split(" ")[0]));
const crash = (px[0] * 86n) / 100n;
log(`SPY traded ${Number(px[0]) / 1e8}, crashing the real market and the pool to ${Number(crash) / 1e8} (-14%)`);
const before = spyValue();
cast(`send ${env.KIT} "setOperator(address)" 0x43a3366052A0dD60542845e51727476c486Cc583 --rpc-url ${B} ${TW}`);
try {
  cast(`send ${env.KIT} "setReal(uint256,uint256,uint256)" 3 ${crash} ${Math.floor(Date.now() / 1000)} --rpc-url ${B} ${TW}`);
  cast(`send ${env.KIT} "move(uint256,uint256)" 3 ${crash} --rpc-url ${B} ${TW}`);
  const t = Date.now();
  let sold = false;
  for (let i = 0; i < 40; i++) { if (spyValue() === 0n) { sold = true; break; } await new Promise((r) => setTimeout(r, 2000)); }
  log(sold ? `SPY sold by the stop-loss after ${((Date.now() - t) / 1000).toFixed(0)} s (it held $${Number(before) / 1e6} of SPY)` : "SPY NOT sold within 80 s");
} finally {
  cast(`send ${env.KIT} "setOperator(address)" ${env.OPS} --rpc-url ${B} ${TW}`);
  log("price mirror key restored");
}
await p.getByText(/SPY was sold by your stop-loss/).waitFor({ timeout: 60000 });
log("dashboard shows: SPY was sold by your stop-loss");
await p.screenshot({ path: `${S}/t-stopped.png`, fullPage: true });
await p.getByRole("button", { name: /Re-arm SPY/ }).click();
await p.getByText(/SPY was sold by your stop-loss/).waitFor({ state: "detached", timeout: 90000 });
log("re-armed from the wallet (prompt #" + prompts + ")");
await b.close();
