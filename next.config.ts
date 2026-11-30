import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Shopify checkout extension is built separately with the Shopify CLI.
  outputFileTracingExcludes: {
    "*": ["./shopify-app/**/*", "./data/**/*"],
  },
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};

export default nextConfig;
