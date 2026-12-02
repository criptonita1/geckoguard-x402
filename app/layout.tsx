import type { Metadata } from "next";
import { Newsreader, Outfit } from "next/font/google";
import Link from "next/link";
import { Mark } from "../components/mark";
import "./globals.css";

const display = Newsreader({ subsets: ["latin"], variable: "--font-display", style: ["normal", "italic"] });
const sans = Outfit({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "GeckoGuard",
  description: "Pay-per-call pre-trade safety for Solana trading agents. x402 on devnet, CoinGecko fair price, Jupiter route check.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${sans.variable}`}>
        <div className="shell">
          <header className="top">
            <Link className="brand" href="/">
              <Mark />
              <span>
                <strong>GeckoGuard</strong>
                <span>x402 pre-trade check</span>
              </span>
            </Link>
            <nav className="nav">
              <Link href="/">Dashboard</Link>
              <Link href="/demo">Demo agent</Link>
              <span className="pill hot">Solana devnet</span>
            </nav>
          </header>
          <main className="page">{children}</main>
          <footer className="site">Data by CoinGecko API. GeckoGuard does not send mainnet transactions.</footer>
        </div>
      </body>
    </html>
  );
}
