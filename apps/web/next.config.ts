import type { NextConfig } from "next";

const config: NextConfig = {
  // Repository policy (BUILD_PLAN.md): no unsolicited AGENTS.md. Next 16 writes one on `next dev` otherwise.
  agentRules: false,
  output: "standalone",
  serverExternalPackages: ["@relate/relate"],
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.API_ORIGIN || "http://127.0.0.1:8000"}/:path*` }];
  },
};
export default config;
