import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JKHub Cloud Gaming — Portal & Queue",
  description:
    "หน้าเว็บหลักและระบบคิวออนไลน์ 24 ชั่วโมงสำหรับบริการสตรีมเกม JKHub Cloud Gaming",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className="dark">
      <body className="min-h-screen bg-[#07090f] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-200">
        {children}
      </body>
    </html>
  );
}
