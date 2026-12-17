import type { Metadata } from "next";
import Link from "next/link";
import { SnowBackground } from "@/components/SnowBackground";

export const metadata: Metadata = {
  title: "วันนี้คิวเต็มแล้ว — JKHub Cloud Gaming",
  description:
    "วันนี้คิวเต็มแล้ว ขอบคุณลูกค้าที่มาอุดหนุน ติดต่อคิววัน พน. ได้ทางเฟสบุ๊ก",
};

const FACEBOOK_URL = "https://www.facebook.com/sarawut.khunwiset.25/";

export default function QueueFullPage() {
  return (
    <div className="jk-stage-full relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10">
      {/* Falling Snow Background (Safari & Chrome) */}
      <SnowBackground />

      {/* Main Queue-Full Card */}
      <main className="relative z-10 w-full max-w-2xl">
        <div className="rounded-3xl border border-rose-400/20 bg-[#0b1120]/90 px-6 py-12 text-center shadow-[0_24px_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] sm:px-14 sm:py-16">
          {/* Animated Icon */}
          <div className="jk-anim-logo mx-auto mb-7 flex h-20 w-20 items-center justify-center rounded-2xl border border-rose-300/25 bg-gradient-to-br from-rose-500 via-pink-600 to-amber-500 shadow-[0_12px_36px_rgba(244,63,94,0.4)]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-10 w-10 text-white"
              aria-hidden="true"
            >
              <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
              <line x1="16" x2="16" y1="2" y2="6" />
              <line x1="8" x2="8" y1="2" y2="6" />
              <line x1="3" x2="21" y1="10" y2="10" />
              <path d="m9 16 2 2 4-4" />
            </svg>
          </div>

          {/* Pixel Retro Tag Badge (Press Start 2P) */}
          <div className="jk-anim-badge mb-5 inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/15 px-4 py-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185]" />
            <span className="font-pixel text-[10px] tracking-wider text-rose-200 sm:text-[11px]">
              QUEUE FULL • JKHUB
            </span>
          </div>

          {/* Hero Title: Kanit Bold (700), 48px-72px, line-height 1.08 */}
          <h1 className="jk-anim-title font-hero text-[46px] tracking-tight text-white sm:text-[62px] md:text-[70px]">
            วันนี้
            <span className="bg-gradient-to-r from-rose-400 via-amber-300 to-orange-400 bg-clip-text text-transparent">
              คิวเต็มแล้ว
            </span>
          </h1>

          {/* Subtitle: Kanit Light (300), 16px-19px, airy line-height */}
          <p className="jk-anim-sub mx-auto mt-5 max-w-lg text-[16px] font-light leading-[1.7] text-slate-200/90 sm:text-[19px]">
            ขอบคุณลูกค้าที่มาอุดหนุน
            <br />
            ติดต่อคิววัน พน. ได้ทางเฟส
          </p>

          {/* Facebook Contact CTA */}
          <div className="jk-anim-cta mt-9 flex flex-col items-center justify-center gap-4">
            <a
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="jk-btn-fb inline-flex w-full items-center justify-center gap-3 rounded-2xl px-9 py-4 text-base font-bold sm:w-auto sm:min-w-[300px] sm:text-lg"
            >
              <span className="relative z-10 inline-flex items-center gap-3">
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
                ติดต่อจองคิวทาง Facebook
              </span>
            </a>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-slate-400 transition hover:bg-white/5 hover:text-slate-200"
            >
              ← กลับหน้าแรก JKHub
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
