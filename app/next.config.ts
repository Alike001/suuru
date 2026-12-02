import type { NextConfig } from "next";
import createMDX from "@next/mdx";
import remarkGfm from "remark-gfm";

const nextConfig: NextConfig = {
  output: "export", // static site: everything is read from the chain in the browser
  images: { unoptimized: true },
  trailingSlash: true,
  pageExtensions: ["ts", "tsx", "md", "mdx"],
};

export default createMDX({ options: { remarkPlugins: [remarkGfm] } })(nextConfig);
