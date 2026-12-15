import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  // Pin the workspace root: a stray lockfile in the home directory otherwise
  // makes Turbopack guess the wrong root.
  turbopack: { root: process.cwd() },
  trailingSlash: true,
  serverExternalPackages: ["better-sqlite3"],
  images: { unoptimized: true },
};

export default nextConfig;
