import type { Metadata } from "next";
import { Kanit, Press_Start_2P } from "next/font/google";
import "./globals.css";

const kanit = Kanit({
  subsets: ["thai", "latin"],
  weight: ["300", "700"],
  variable: "--font-kanit",
  display: "swap",
});

const pressStart2P = Press_Start_2P({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-press-start",
  display: "swap",
});

export const metadata: Metadata = {
  title: "JKHub Cloud Gaming",
  description:
    "ยินดีต้อนรับสู่ JKHub Cloud Gaming — เข้าสู่ห้องเล่นเกมและจองคิวออนไลน์",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`dark ${kanit.variable} ${pressStart2P.variable}`}
    >
      <head>
        <link rel="dns-prefetch" href="https://play-jkhub.duckdns.org" />
        <link
          rel="preconnect"
          href="https://play-jkhub.duckdns.org"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-dvh bg-[#060911] text-[#f8fafc] antialiased selection:bg-blue-500/30 selection:text-blue-200">
        {children}
      </body>
    </html>
  );
}
