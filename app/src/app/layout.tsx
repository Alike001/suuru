import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Header } from "@/components/header";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument" });

export const metadata: Metadata = {
  title: "Suuru · patience for your stock tokens",
  description:
    "Your stock tokens trade around the clock. The real market does not. Suuru keeps your rules running at night and over weekends, and asks whether a price is real before it touches your money. Built on Reactive Network.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-mood="day" suppressHydrationWarning>
      <body className={`${geist.variable} ${mono.variable} ${serif.variable} relative min-h-screen`}>
        <Providers>
          <div className="relative z-10">
            <Header />
            {children}
          </div>
        </Providers>
      </body>
    </html>
  );
}
