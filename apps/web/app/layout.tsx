import type { Metadata, Viewport } from "next";
import { Geist_Mono, Manrope } from "next/font/google";
import "../styles/tokens.css";
import "../styles/bundle.css";
import "./globals.css";
import "../styles/sealsets-fan.css";
import { Providers } from "./providers.tsx";

const manrope = Manrope({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-manrope", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], weight: ["300", "400"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Countersign", template: "%s · Countersign" },
  description: "Pay a merchant on a schedule with a book of signed cheques. No allowance, no deposit, cancel any future cheque for free.",
  applicationName: "Countersign",
  openGraph: { siteName: "Countersign", title: "Countersign", description: "Pay a merchant on a schedule with a book of signed cheques, with a payout sealed by a post-quantum key." },
  twitter: { card: "summary", title: "Countersign", description: "Pay a merchant on a schedule with a book of signed cheques, with a payout sealed by a post-quantum key." },
};
export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${geistMono.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
