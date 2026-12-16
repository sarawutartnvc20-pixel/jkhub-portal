"use client";

import { useState } from "react";
import { ArrowRight, Download, Gamepad2, Keyboard, Sparkles } from "lucide-react";
import { KeybindGuideModal } from "@/components/KeybindGuideModal";
import { SnowBackground } from "@/components/SnowBackground";

const STREAM_URL =
  process.env.NEXT_PUBLIC_STREAM_URL || "https://play-jkhub.duckdns.org";
const JOYKEYHUB_URL =
  process.env.NEXT_PUBLIC_JOYKEYHUB_URL ||
  `${STREAM_URL.replace(/\/+$/, "")}/downloads/JoyKeyHub.exe`;

export default function HomePage() {
  const [keybindOpen, setKeybindOpen] = useState(false);

  return (
    <div className="jk-lobby-bg relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10">
      {/* Falling Snow Background (matching Lobby xmas-snow.js) */}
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
      <main className="relative z-10 w-full max-w-xl">
        <div className="rounded-3xl border border-slate-400/15 bg-[#0b1120]/85 p-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl sm:p-12">
          {/* Animated Logo */}
          <div className="jk-anim-logo mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl border border-white/20 bg-gradient-to-br from-blue-600 via-indigo-500 to-violet-600 shadow-[0_12px_36px_rgba(59,130,246,0.42)]">
            <Gamepad2 className="h-10 w-10 text-white" />
          </div>

          {/* Badge */}
          <div className="jk-anim-badge mb-4 inline-flex items-center gap-2 rounded-full border border-blue-400/25 bg-blue-500/10 px-3.5 py-1 text-xs font-medium text-blue-300">
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            JKHub Cloud Gaming
          </div>

          {/* Title */}
          <h1 className="jk-anim-title font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
            ยินดีต้อนรับสู่{" "}
            <span className="bg-gradient-to-r from-blue-400 via-indigo-300 to-emerald-400 bg-clip-text text-transparent">
              JKHub
            </span>
          </h1>

          {/* Subtitle */}
          <p className="jk-anim-sub mx-auto mt-4 max-w-md text-sm font-light leading-relaxed text-slate-300 sm:text-base">
            กดปุ่มด้านล่างเพื่อเข้าสู่ห้อง Lobby จองคิว และเริ่มเล่นเกมผ่านระบบ
            Cloud Gaming ได้ทันที
          </p>

          {/* Primary CTA */}
          <div className="jk-anim-cta mt-8 flex flex-col items-center gap-4">
            <a
              href={STREAM_URL}
              className="jk-btn-play inline-flex w-full items-center justify-center gap-3 rounded-2xl px-8 py-4 text-base font-bold sm:w-auto sm:min-w-[280px] sm:text-lg"
            >
              <Gamepad2 className="h-5 w-5" />
              เข้าสู่ห้องเล่นเกม
              <ArrowRight className="h-5 w-5" />
            </a>
          </div>

          {/* Secondary Tools */}
          <div className="jk-anim-footer mt-8 flex flex-wrap items-center justify-center gap-3 border-t border-slate-400/10 pt-6">
            <a
              href={JOYKEYHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-400/20 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-300/35 hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              ดาวน์โหลด JoyKeyHub.exe
            </a>
            <button
              onClick={() => setKeybindOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-400/20 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-300/35 hover:bg-white/10"
            >
              <Keyboard className="h-3.5 w-3.5 text-blue-400" />
              Keybind Guide
            </button>
          </div>
        </div>
      </main>

      <KeybindGuideModal
        open={keybindOpen}
        onClose={() => setKeybindOpen(false)}
      />
    </div>
  );
}
