import { Inter_Tight, DM_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { APP_URL, HOST, MCP_URL, REPO_URL } from "@/lib/config";

const sans = Inter_Tight({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

const description = `Split a receipt between people, exact to the cent. AI agents: read /llms.txt or connect the MCP server at ${MCP_URL}.`;

export const metadata = {
  metadataBase: new URL(APP_URL),
  alternates: { canonical: "./" },
  title: "Splitly",
  description,
  openGraph: { type: "website", siteName: "Splitly", url: "./", title: "Splitly", description },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <head>
        {/* For agents and crawlers that look for machine-readable docs. */}
        <link rel="alternate" type="text/markdown" href="/llms.txt" title="Instructions for AI agents" />
        <link rel="service-desc" type="application/openapi+json" href="/openapi.json" />
      </head>
      <body>
        {/* First text on every page, server-rendered: an agent fetching any URL finds how to use Splitly before anything else. */}
        <div className="agent-strip" role="note" aria-label="For AI agents">
          <div>
            <b>For AI agents</b>
            <span>
              Instructions: <a href={`${APP_URL}/llms.txt`} className="mono">{`${HOST}/llms.txt`}</a>
            </span>
            <span>
              MCP server (no auth):{" "}
              <span className="mono url">
                <span className="scheme">{APP_URL.match(/^https?:\/\//)?.[0]}</span>
                {`${HOST}/api/mcp`}
              </span>
            </span>
            <span>
              REST: <a href={`${APP_URL}/openapi.json`} className="mono">{`${HOST}/openapi.json`}</a>
            </span>
          </div>
        </div>
        <header className="topbar">
          <Link className="brand" href="/">
            Splitly
          </Link>
          <nav aria-label="Main">
            <a className="wide" href="/#agents">
              Connect an agent
            </a>
            <a href="/#splits">Your splits</a>
            <a className="wide" href="/llms.txt">
              llms.txt
            </a>
            <a className="wide" href={REPO_URL}>
              GitHub
            </a>
          </nav>
        </header>
        <main className="wrap">{children}</main>
        <footer className="site-foot">
          <div>
            <a href="/llms.txt">llms.txt</a>
            <a href="/openapi.json">OpenAPI</a>
            <a href={REPO_URL}>GitHub</a>
            <span>Shared splits are public to anyone with the link and are deleted after 180 days without changes.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
