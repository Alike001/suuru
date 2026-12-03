import { defineChain } from "viem";
import { baseSepolia } from "viem/chains";

export const lasna = defineChain({
  id: 5318007,
  name: "Reactive Lasna",
  nativeCurrency: { name: "lREACT", symbol: "lREACT", decimals: 18 },
  rpcUrls: { default: { http: ["https://lasna-rpc.rnk.dev"] } },
  blockExplorers: { default: { name: "Reactscan", url: "https://lasna.reactscan.net" } },
  testnet: true,
});

export const reactiveMainnet = defineChain({
  id: 1597,
  name: "Reactive Network",
  nativeCurrency: { name: "REACT", symbol: "REACT", decimals: 18 },
  rpcUrls: { default: { http: ["https://mainnet-rpc.rnk.dev"] } },
  blockExplorers: { default: { name: "Reactscan", url: "https://reactscan.net" } },
});

export const robinhood = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: {
      http: ["https://rpc.mainnet.chain.robinhood.com", "https://robinhood-rpc.publicnode.com", "https://robinhood.drpc.org"],
    },
  },
  blockExplorers: { default: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com" } },
});

export type NetworkKey = "demo" | "testnet" | "mainnet";

export type Network = {
  key: NetworkKey;
  label: string;
  blurb: string;
  chain: typeof baseSepolia | typeof robinhood;
  rpcs: string[];
  reactive: typeof lasna | typeof reactiveMainnet;
  live: boolean;
  factory?: `0x${string}`;
  /** Factories of earlier versions: their vaults still work and stay reachable. */
  legacy?: `0x${string}`[];
  launcher?: `0x${string}`;
  stage?: `0x${string}`;
  kit?: `0x${string}`;
  usd?: `0x${string}`;
  worker?: string;
  usdSymbol: string;
  playMoney: boolean;
};

const BASE_RPCS = ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org"];

export const NETWORKS: Record<NetworkKey, Network> = {
  demo: {
    key: "demo",
    label: "Demo",
    blurb: "A demo wallet in your browser, play money, your own sandbox stocks you can crash or squeeze.",
    chain: baseSepolia,
    rpcs: BASE_RPCS,
    reactive: lasna,
    live: true,
    factory: "0x6D4B105f6789D7cd43e3b44bceE156F6b38E2fA6",
    legacy: ["0x917805e987C224b0326Af76333F3Dc8207E2F4ee", "0x51EE25651398A8A7d96F7384a8BC0856DB4d0F36", "0xAc9E8255295Dec1E47Ee511BA6d2392b22E80EA3", "0x830A9107E8805f0561C4DfBe2b4Be3e4068d8D2b"],
    launcher: "0x2d8983253568B363615fe1f5956813b8a6d848Ac",
    stage: "0x3bfc2BcdC4faaEd9d485dEd6a070a74b76f5aA15",
    kit: "0x47A7AbFDA170100FC952B77f8E5A0C22275204b0",
    usd: "0x44E53721e9127d06c5AA70BBDac5D7decED9D0B5",
    worker: "https://suuru-worker.hammedoye10.workers.dev",
    usdSymbol: "tUSD",
    playMoney: true,
  },
  testnet: {
    key: "testnet",
    label: "Testnet",
    blurb: "Your own wallet on Base Sepolia, test stocks that follow real Robinhood prices minute by minute.",
    chain: baseSepolia,
    rpcs: BASE_RPCS,
    reactive: lasna,
    live: true,
    factory: "0x6D4B105f6789D7cd43e3b44bceE156F6b38E2fA6",
    legacy: ["0x917805e987C224b0326Af76333F3Dc8207E2F4ee", "0x51EE25651398A8A7d96F7384a8BC0856DB4d0F36", "0xAc9E8255295Dec1E47Ee511BA6d2392b22E80EA3", "0x830A9107E8805f0561C4DfBe2b4Be3e4068d8D2b"],
    launcher: "0x2d8983253568B363615fe1f5956813b8a6d848Ac",
    kit: "0x47A7AbFDA170100FC952B77f8E5A0C22275204b0",
    usd: "0x44E53721e9127d06c5AA70BBDac5D7decED9D0B5",
    worker: "https://suuru-worker.hammedoye10.workers.dev",
    usdSymbol: "tUSD",
    playMoney: true,
  },
  mainnet: {
    key: "mainnet",
    label: "Mainnet",
    blurb: "Real stock tokens on Robinhood Chain, watched by Reactive Network.",
    chain: robinhood,
    rpcs: robinhood.rpcUrls.default.http as unknown as string[],
    reactive: reactiveMainnet,
    live: true, // deployed 3 Dec 2026 (deployments/mainnet.md)
    factory: "0xCE7427CD499c0755aD2697A10C03742658d784BD",
    legacy: ["0x56eAE65851F641B2065c74A4e49e111cA1f42f4c"],
    launcher: "0x228C325A67075B58C694A2a1549f842b1Af572C3",
    usd: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
    worker: "https://suuru-worker.hammedoye10.workers.dev",
    usdSymbol: "USDG",
    playMoney: false,
  },
};

export const SYMBOLS = ["NVDA", "AAPL", "TSLA", "SPY", "GME"] as const;
export const NAMES: Record<string, string> = {
  NVDA: "NVIDIA",
  AAPL: "Apple",
  TSLA: "Tesla",
  SPY: "S&P 500 ETF",
  GME: "GameStop",
};
