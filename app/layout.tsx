import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kallio Physio — WebMCP booking demo",
  description: "Appointment booking forms exposed as declarative WebMCP tools",
};

// Origin-trial tokens let visitors use WebMCP without a browser flag.
// Each token is tied to one origin (e.g. https://your-app.vercel.app) and one browser vendor.
// Also sent as an Origin-Trial response header (next.config.ts). Either works in Chrome,
// even though Next.js places this <meta> after its own <script> tags.
// Comma-separated; read at build time, so redeploy after changing.
const originTrialTokens = (process.env.WEBMCP_ORIGIN_TRIAL_TOKENS ?? "")
  .split(",")
  .map((t) => t.trim())
  .filter(Boolean);

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {originTrialTokens.map((token) => (
          <meta key={token} httpEquiv="origin-trial" content={token} />
        ))}
      </head>
      <body>{children}</body>
    </html>
  );
}
