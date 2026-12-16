import type { Metadata } from "next";
import { Chakra_Petch, Kanit } from "next/font/google";
import "./globals.css";

const kanit = Kanit({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-kanit",
  display: "swap",
});

const chakraPetch = Chakra_Petch({
  subsets: ["thai", "latin"],
  weight: ["600", "700"],
  variable: "--font-chakra",
  display: "swap",
});

export const metadata: Metadata = {
  title: "JKHub Cloud Gaming",
  description: "ยินดีต้อนรับสู่ JKHub Cloud Gaming — เข้าสู่ห้องเล่นเกมและจองคิวออนไลน์",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`dark ${kanit.variable} ${chakraPetch.variable}`}
    >
      <body className="min-h-dvh bg-[#060911] text-[#f8fafc] antialiased selection:bg-blue-500/30 selection:text-blue-200">
        {children}
      </body>
    </html>
  );
}
