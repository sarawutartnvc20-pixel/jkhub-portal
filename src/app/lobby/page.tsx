"use client";

import { useEffect } from "react";
import { ArrowRight, Gamepad2, Loader2 } from "lucide-react";

export default function LobbyRedirectPage() {
  useEffect(() => {
    window.location.replace("/go");
  }, []);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#060913] px-4 text-center text-slate-100">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0d1424]/90 p-8 shadow-2xl">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-lg">
          <Gamepad2 className="h-7 w-7" />
        </div>
        <div className="mb-2 inline-flex items-center gap-2 text-sm font-bold text-cyan-300">
          <Loader2 className="h-4 w-4 animate-spin" />
          กำลังพาไปยังหน้าจองคิว &amp; ห้องเล่นเกม...
        </div>
        <p className="mb-6 text-xs text-slate-400">
          หากหน้าเว็บไม่เปลี่ยนให้อัตโนมัติ กดปุ่มด้านล่างได้เลยครับ
        </p>
        <a
          href="/go"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg transition hover:brightness-110"
        >
          เข้าสู่หน้าห้องเล่นเกม JKHub
          <ArrowRight className="h-4 w-4" />
        </a>
      </div>
    </main>
  );
}
