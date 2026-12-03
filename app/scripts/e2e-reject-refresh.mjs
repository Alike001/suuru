// A real person's testnet path, with a test wallet injected the way MetaMask is (EIP-1193 + EIP-6963).
import { chromium } from "playwright-core";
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
      if (prompts === Number(process.env.REJECT_AT)) { log("   -> REJECTED by the user"); throw Object.assign(new Error("User rejected the request."), { code: 4001 }); }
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
await p.getByRole("button", { name: /Start Suuru/ }).click();
await p.waitForTimeout(12000);
log("after the rejection the page says: " + (await p.locator("main").innerText()).split("Your basket")[1]?.slice(-400).replace(/\n+/g, " | "));
await p.screenshot({ path: `${S}/b-rejected.png`, fullPage: true });
await p.reload();
await p.waitForTimeout(8000);
log("after refresh: " + (await p.locator("main").innerText()).slice(0, 700).replace(/\n+/g, " | "));
await p.screenshot({ path: `${S}/b-refreshed.png`, fullPage: true });
await p.getByRole("button", { name: /Start Suuru/ }).click({ timeout: 30000 });
await p.getByRole("heading", { name: "What Suuru did" }).waitFor({ timeout: 240000 });
await p.waitForTimeout(8000);
log(`dashboard after ${prompts} prompts; vault value: ` + (await p.locator(".serif.num").first().textContent()));
await b.close();
