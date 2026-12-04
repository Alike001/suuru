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
    <main className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-8 md:grid-cols-[200px_minmax(0,1fr)] md:gap-10 md:py-10">
      <nav className="-mx-1 flex flex-wrap gap-1 text-[14px] md:mx-0 md:block md:space-y-1">
        {PAGES.map(([href, label]) => (
          <Link key={href} href={href} className="block rounded-[6px] border border-border px-2.5 py-1 text-ink-2 hover:bg-hairline hover:text-ink md:border-0 md:px-2 md:py-1.5">{label}</Link>
        ))}
      </nav>
      <article className="docs min-w-0 max-w-2xl">{children}</article>
    </main>
  );
}
