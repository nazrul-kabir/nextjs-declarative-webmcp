import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kallio Physio — WebMCP booking demo",
  description: "Appointment booking forms exposed as declarative WebMCP tools",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
