"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Gamepad2, Loader2 } from "lucide-react";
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
  const [entering, setEntering] = useState(false);
  const [slowWarning, setSlowWarning] = useState(false);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Non-blocking background check so the UI can show host status without ever blocking button clicks
  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 4500);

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
      if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    };
  }, []);

  function handleEnterClick(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    setEntering(true);
    setSlowWarning(false);

    if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    slowTimerRef.current = setTimeout(() => {
      setEntering(false);
      setSlowWarning(true);
    }, 5000);

    window.location.href = STREAM_URL;
  }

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

          {/* Primary CTA — Direct redirect to full original JKHub Lobby & Stream server */}
          <div className="jk-anim-cta mt-9 flex flex-col items-center justify-center gap-3">
            <a
              href={STREAM_URL}
              onClick={handleEnterClick}
              className="jk-btn-play inline-flex w-full items-center justify-center gap-3 rounded-2xl px-9 py-4 text-base font-bold sm:w-auto sm:min-w-[300px] sm:text-lg"
            >
              <span className="relative z-10 inline-flex items-center gap-3">
                {entering ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Gamepad2 className="h-5 w-5" />
                )}
                {entering ? "กำลังเข้าสู่ห้องเล่นเกม..." : "เข้าสู่ห้องเล่นเกม"}
                <ArrowRight className="h-5 w-5" />
              </span>
            </a>

            {hostStatus === "offline" && !slowWarning && (
              <p className="inline-flex items-center gap-1.5 text-xs text-amber-300/90">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  ยังไม่พบสัญญาณจากคอมโฮสต์ — หากเปิดเครื่องและรัน{" "}
                  <code className="rounded bg-white/10 px-1 py-0.5 text-[11px]">
                    start_stream.bat
                  </code>{" "}
                  แล้ว กดเข้าห้องด้านบนได้เลย
                </span>
              </p>
            )}

            {slowWarning && (
              <div className="mt-1 max-w-md rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs leading-relaxed text-amber-200">
                ไม่สามารถเชื่อมต่อไปยัง{" "}
                <span className="font-semibold underline">
                  play-jkhub.duckdns.org
                </span>{" "}
                ได้ในขณะนี้ — กรุณาตรวจสอบว่าคอมโฮสต์เปิดอยู่และรัน{" "}
                <code>start_stream.bat</code> แล้ว หรือ{" "}
                <a
                  href={STREAM_URL}
                  className="font-bold text-emerald-300 underline"
                >
                  กดลองเข้าอีกครั้ง
                </a>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
