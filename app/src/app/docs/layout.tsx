import Link from "next/link";

const PAGES = [
  ["/docs/", "What Suuru is"],
  ["/docs/how-it-works/", "How it works"],
  ["/docs/rules/", "Your rules"],
  ["/docs/demo/", "Demo, testnet, mainnet"],
  ["/docs/safety/", "Safety and limits"],
  ["/docs/builders/", "For builders"],
];

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-4 py-10 md:grid-cols-[200px_1fr]">
      <nav className="space-y-1 text-[14px]">
        {PAGES.map(([href, label]) => (
          <Link key={href} href={href} className="block rounded-[6px] px-2 py-1.5 text-ink-2 hover:bg-hairline hover:text-ink">{label}</Link>
        ))}
      </nav>
      <article className="docs max-w-2xl">{children}</article>
    </main>
  );
}
