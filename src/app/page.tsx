"use client";

import Link from "next/link";
import { ArrowRight, Gamepad2 } from "lucide-react";
import { SnowBackground } from "@/components/SnowBackground";

export default function HomePage() {
  return (
    <div className="jk-lobby-bg relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10">
      {/* Falling Snow Background */}
      <SnowBackground />

      {/* Ambient Animated Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="jk-orb absolute -top-28 left-1/4 h-80 w-80 rounded-full bg-blue-500/15 blur-[110px]" />
        <div
          className="jk-orb absolute -bottom-28 right-1/4 h-80 w-80 rounded-full bg-emerald-500/12 blur-[110px]"
          style={{ animationDelay: "2.2s" }}
        />
      </div>

      {/* Main Welcome Card */}
      <main className="relative z-10 w-full max-w-2xl">
        <div className="rounded-3xl border border-slate-400/15 bg-[#0b1120]/85 px-6 py-12 text-center shadow-[0_24px_80px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl sm:px-14 sm:py-16">
          {/* Animated Logo */}
          <div className="jk-anim-logo mx-auto mb-7 flex h-20 w-20 items-center justify-center rounded-2xl border border-white/20 bg-gradient-to-br from-blue-600 via-indigo-500 to-violet-600 shadow-[0_12px_36px_rgba(59,130,246,0.42)]">
            <Gamepad2 className="h-10 w-10 text-white" />
          </div>

          {/* Pixel Retro Step / Tag Badge (Press Start 2P) */}
          <div className="jk-anim-badge mb-5 inline-flex items-center gap-2 rounded-full border border-blue-400/25 bg-blue-500/10 px-4 py-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span className="font-pixel text-[10px] tracking-wider text-blue-200 sm:text-[11px]">
              GTA VI • JKHUB LOBBY
            </span>
          </div>

          {/* Hero Title: Kanit Bold (700), 48px-72px, line-height 1.08 */}
          <h1 className="jk-anim-title font-hero text-[48px] tracking-tight text-white sm:text-[64px] md:text-[72px]">
            ยินดีต้อนรับสู่{" "}
            <span className="bg-gradient-to-r from-blue-400 via-indigo-300 to-emerald-400 bg-clip-text text-transparent">
              JKHub
            </span>
          </h1>

          {/* Description: Kanit Light (300), 15px-18px, line-height 1.68 */}
          <p className="jk-anim-sub mx-auto mt-5 max-w-lg text-[15px] font-light leading-[1.68] text-slate-300/85 sm:text-[18px]">
            เปิดจองคิวและตรวจสอบสถานะเครื่องได้ตลอด 24 ชั่วโมง
            กดปุ่มด้านล่างเพื่อเข้าสู่หน้า Lobby จองคิวและเตรียมเข้าเล่นเกมได้เลย
          </p>

          {/* Primary CTA -> Internal /lobby page (works 24/7 even when host PC is sleeping) */}
          <div className="jk-anim-cta mt-9 flex justify-center">
            <Link
              href="/lobby"
              className="jk-btn-play inline-flex w-full items-center justify-center gap-3 rounded-2xl px-9 py-4 text-base font-bold sm:w-auto sm:min-w-[300px] sm:text-lg"
            >
              <span className="relative z-10 inline-flex items-center gap-3">
                <Gamepad2 className="h-5 w-5" />
                เข้าสู่ห้องเล่นเกม
                <ArrowRight className="h-5 w-5" />
              </span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
