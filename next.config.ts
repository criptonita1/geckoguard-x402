import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@solana/kit", "@x402/svm", "@x402/core", "@x402/fetch", "@scure/base"],
};

export default nextConfig;
