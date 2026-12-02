"use client";

import { createAppKit } from "@reown/appkit/react";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import type { AppKitNetwork } from "@reown/appkit/networks";
import { baseSepolia } from "viem/chains";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { type ReactNode, useState } from "react";
import { robinhood } from "@/config/networks";
import { MoodProvider } from "./mood";
import { NetworkProvider } from "./network";

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "missing-project-id";
const networks = [baseSepolia, robinhood] as unknown as [AppKitNetwork, ...AppKitNetwork[]];

const wagmiAdapter = new WagmiAdapter({ networks, projectId, ssr: false });

createAppKit({
  adapters: [wagmiAdapter],
  networks,
  projectId,
  metadata: {
    name: "Suuru",
    description: "Patience for your stock tokens while Wall Street sleeps.",
    url: typeof window !== "undefined" ? window.location.origin : "https://suuru.iamalikex.tech",
    icons: ["https://suuru.iamalikex.tech/icon.svg"],
  },
  features: { analytics: false, email: false, socials: false, swaps: false, onramp: false },
  themeVariables: { "--w3m-accent": "#C8741A", "--w3m-border-radius-master": "2px" },
});

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } }));
  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig}>
      <QueryClientProvider client={qc}>
        <MoodProvider>
          <NetworkProvider>{children}</NetworkProvider>
        </MoodProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
