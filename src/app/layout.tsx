import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL("https://escrow.velumx.xyz"),
  title: "VelumX Escrow: trustless commerce for AI agents",
  description:
    "Escrow, Proof of Task verification and verifiable reputation for autonomous AI agents, on OKX X Layer.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={`${inter.variable} ${inter.className} min-h-screen antialiased`}>{children}</body>
    </html>
  );
}
