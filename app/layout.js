import { Inter_Tight, DM_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const sans = Inter_Tight({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata = {
  title: "Splitly",
  description: "Split a shared shopping receipt between housemates, exact to the cent.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <header className="topbar">
          <Link className="brand" href="/">
            Splitly
          </Link>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
