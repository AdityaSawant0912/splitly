import { Inter_Tight, DM_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { REPO_URL } from "@/lib/config";

const sans = Inter_Tight({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata = {
  title: "Splitly",
  description: "Split a shared shopping receipt between housemates, exact to the cent.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <head>
        {/* For agents and crawlers that look for machine-readable docs. */}
        <link rel="alternate" type="text/plain" href="/llms.txt" title="Splitly for LLMs" />
        <link rel="service-desc" type="application/json" href="/openapi.json" />
      </head>
      <body>
        <header className="topbar">
          <Link className="brand" href="/">
            Splitly
          </Link>
        </header>
        <main className="wrap">{children}</main>
        <footer className="site-foot">
          <a href="/llms.txt">llms.txt</a>
          <a href="/openapi.json">OpenAPI</a>
          <a href={REPO_URL}>GitHub</a>
          <span>Shared splits are public to anyone with the link and are deleted after 180 days without changes.</span>
        </footer>
      </body>
    </html>
  );
}
