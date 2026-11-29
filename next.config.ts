import type { NextConfig } from "next";

// Origin-trial tokens let visitors use WebMCP in Chrome without a browser flag.
// Sent as an `Origin-Trial` response header (read before any HTML is parsed) and
// as a <meta> in app/layout.tsx. Either one works in Chrome 153; the header is the
// belt-and-braces option. Chrome tokens do nothing in Edge or in Electron-based
// browsers. Comma-separated; read at build time, so redeploy after changing.
const originTrialTokens = (process.env.WEBMCP_ORIGIN_TRIAL_TOKENS ?? "")
  .split(",")
  .map((t) => t.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    if (originTrialTokens.length === 0) return [];
    return [
      {
        source: "/:path*",
        headers: [{ key: "Origin-Trial", value: originTrialTokens.join(", ") }],
      },
    ];
  },
};

export default nextConfig;
