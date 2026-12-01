import type { NextConfig } from "next";

// The FastAPI backend. The browser only talks to this Next.js app; /api/* is forwarded,
// so the session cookie stays on one origin.
const API_URL = process.env.STOCKSENSE_API_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
