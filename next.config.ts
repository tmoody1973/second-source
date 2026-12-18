import type { NextConfig } from "next";
import { withEve } from "eve/next";

/**
 * Security headers on every response (security review M9). No Content-Security-Policy: one strict enough to matter would need
 * testing against React Flow and OpenUI in a production build first. X-Frame-Options DENY: nothing frames this app.
 */
export const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  headers: async () => [{ source: "/:path*", headers: SECURITY_HEADERS }],
  cacheComponents: true,
  partialPrefetching: true,
  // The shared link's preview picture reads its fonts from disk (app/s/[id]/preview.png/route.tsx).
  outputFileTracingIncludes: { "/s/\\[id\\]/preview.png": ["./assets/fonts/**/*"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withEve(nextConfig);
