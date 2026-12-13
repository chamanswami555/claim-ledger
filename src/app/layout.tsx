import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Silkscreen } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const sans = Geist({ variable: "--font-geist", subsets: ["latin"], weight: ["400", "500", "600"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], weight: ["400", "500"] });
const pixel = Silkscreen({ variable: "--font-pixel", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: `${BRAND.name}: what your health insurer will deduct, before discharge`,
  description:
    "Upload an Indian hospital bill and the health policy wording. See each deduction the insurer is likely to make, the clause behind it, and what to ask the hospital to remove.",
};

export const viewport: Viewport = { themeColor: "#f8f9f9" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${pixel.variable}`}>
      <body>{children}</body>
    </html>
  );
}
