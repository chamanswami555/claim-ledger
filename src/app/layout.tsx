import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, IBM_Plex_Mono, Newsreader } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const display = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"], weight: ["500", "600"] });
const body = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"] });
const mono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: `${BRAND.name}: what your health insurer will deduct, before discharge`,
  description:
    "Upload an Indian hospital bill and the health policy wording. See each deduction the insurer is likely to make, the clause behind it, and what to ask the hospital to remove.",
};

export const viewport: Viewport = { themeColor: "#c6ccd3" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
