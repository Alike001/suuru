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
    factory: "0x51EE25651398A8A7d96F7384a8BC0856DB4d0F36",
    launcher: "0xF9c9A8778859B093E0785b7125C806cd71C7b03C",
    stage: "0xce2194Cf7659cFE350C68d8398E332bA91C1BeBc",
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
    factory: "0x51EE25651398A8A7d96F7384a8BC0856DB4d0F36",
    launcher: "0xF9c9A8778859B093E0785b7125C806cd71C7b03C",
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
