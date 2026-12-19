import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Lint runs separately in CI (typecheck + build); keep builds deterministic.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
