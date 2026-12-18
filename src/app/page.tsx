"use client";

import { useEffect, useState } from "react";
import { SnowBackground } from "@/components/SnowBackground";

const DEFAULT_STREAM_URL = "https://play-jkhub.duckdns.org/";

function resolveStreamUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_STREAM_URL || "").trim();
  if (
    raw &&
    /^https:\/\/[a-z0-9.-]+/i.test(raw) &&
    !/localhost|127\.0\.0\.1/i.test(raw)
  ) {
    return raw.endsWith("/") ? raw : `${raw}/`;
  }
  return DEFAULT_STREAM_URL;
}

const STREAM_URL = resolveStreamUrl();

type HostStatus = "checking" | "online" | "offline";

export default function HomePage() {
  const [hostStatus, setHostStatus] = useState<HostStatus>("checking");

  // Non-blocking background check for the small status indicator dot only
  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 3500);

    fetch(`${STREAM_URL}api/jkhub/state`, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then((res) => {
        if (!cancelled) setHostStatus(res.ok ? "online" : "offline");
      })
      .catch(() => {
        if (!cancelled) setHostStatus("offline");
      })
      .finally(() => {
        clearTimeout(tid);
      });

    return () => {
      cancelled = true;
      clearTimeout(tid);
      ctrl.abort();
    };
  }, []);

  return (
    <div className="jk-lobby-bg relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10">
      {/* Falling Snow Background */}
      <SnowBackground />

      {/* Main Welcome Card */}
      <main className="relative z-10 w-full max-w-2xl">
        <div className="rounded-3xl border border-slate-400/15 bg-[#0b1120]/88 px-6 py-12 text-center shadow-[0_24px_80px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] sm:px-14 sm:py-16">
          {/* Animated Logo */}
          <div className="jk-anim-logo mx-auto mb-7 flex h-20 w-20 items-center justify-center rounded-2xl border border-white/20 bg-gradient-to-br from-blue-600 via-indigo-500 to-violet-600 shadow-[0_12px_36px_rgba(59,130,246,0.42)]">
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
              <line x1="6" x2="10" y1="11" y2="11" />
              <line x1="8" x2="8" y1="9" y2="13" />
              <line x1="15" x2="15.01" y1="12" y2="12" />
              <line x1="18" x2="18.01" y1="10" y2="10" />
              <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
            </svg>
          </div>

          {/* Pixel Retro Tag Badge (Press Start 2P) */}
          <div className="jk-anim-badge mb-5 inline-flex items-center gap-2 rounded-full border border-blue-400/25 bg-blue-500/10 px-4 py-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                hostStatus === "online"
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : hostStatus === "offline"
                    ? "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
                    : "animate-pulse bg-sky-400 shadow-[0_0_8px_#38bdf8]"
              }`}
            />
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
            กดปุ่มด้านล่างเพื่อเข้าสู่ห้อง Lobby จองคิว ล็อคอินสมาชิก
            และเริ่มเล่นเกมผ่านระบบ Cloud Gaming ได้ทันที
          </p>

          {/* Primary CTA — Goes through /go to check 24/7 Queue-Full switch */}
          <div className="jk-anim-cta mt-9 flex flex-col items-center justify-center gap-3">
            <a
              href="/go"
              className="jk-btn-play inline-flex w-full items-center justify-center gap-3 rounded-2xl px-9 py-4 text-base font-bold sm:w-auto sm:min-w-[300px] sm:text-lg"
            >
              <span className="relative z-10 inline-flex items-center gap-3">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <line x1="6" x2="10" y1="11" y2="11" />
                  <line x1="8" x2="8" y1="9" y2="13" />
                  <line x1="15" x2="15.01" y1="12" y2="12" />
                  <line x1="18" x2="18.01" y1="10" y2="10" />
                  <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
                </svg>
                เข้าสู่ห้องเล่นเกม
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </span>
            </a>

            <a
              href="https://www.facebook.com/sarawut.khunwiset.25/"
              target="_blank"
              rel="noopener noreferrer"
              className="jk-btn-fb inline-flex w-full items-center justify-center gap-2.5 rounded-2xl px-8 py-3.5 text-sm font-bold sm:w-auto sm:min-w-[300px] sm:text-base"
            >
              <span className="relative z-10 inline-flex items-center gap-2.5">
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
                ติดต่อจองคิวให้
              </span>
            </a>

            {hostStatus === "offline" && (
              <p className="text-xs text-amber-300/90">
                ยังไม่พบสัญญาณจากคอมโฮสต์ — หากเปิดเครื่องและรัน{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 text-[11px]">
                  start_stream.bat
                </code>{" "}
                แล้ว กดเข้าห้องด้านบนได้เลย
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
