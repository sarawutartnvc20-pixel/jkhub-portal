"use client";

import { Keyboard, X, Gamepad2, Monitor, Volume2 } from "lucide-react";

interface KeybindGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const KEYBINDS = [
  {
    keys: "Ctrl + Alt + Shift + Q",
    desc: "ออกจากโหมดสตรีม / ตัดการเชื่อมต่อห้องเล่นเกม",
  },
  {
    keys: "Ctrl + Alt + Shift + Z",
    desc: "สลับการล็อกเมาส์ (Mouse Lock / Relative Mode)",
  },
  {
    keys: "Ctrl + Alt + Shift + S",
    desc: "เปิด/ปิด แถบสถิติประสิทธิภาพ (FPS, Latency, Bitrate)",
  },
  {
    keys: "Ctrl + Alt + Shift + X",
    desc: "สลับโหมดเต็มหน้าจอ (Fullscreen)",
  },
  {
    keys: "F11",
    desc: "ขยายหน้าต่างเบราว์เซอร์เต็มจอ",
  },
];

export function KeybindGuideModal({ open, onClose }: KeybindGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-800 bg-[#0d121f] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <Keyboard className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                Keybind Guide &amp; คู่มือการควบคุม
              </h2>
              <p className="text-xs text-slate-400">
                ปุ่มลัดสำหรับ Moonlight-Web และการใช้งาน JoyKeyHub
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {KEYBINDS.map((item) => (
            <div
              key={item.keys}
              className="flex flex-col justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/60 px-4 py-3 sm:flex-row sm:items-center"
            >
              <span className="text-sm text-slate-300">{item.desc}</span>
              <kbd className="inline-flex shrink-0 items-center rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs font-semibold text-cyan-300">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
              <Gamepad2 className="h-4 w-4" />
              JoyKeyHub.exe
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              สำหรับผู้ใช้ Windows เปิดโปรแกรมก่อนเข้าเล่นเพื่อจำลองจอยและแมปปุ่มคีย์บอร์ด
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-cyan-400">
              <Monitor className="h-4 w-4" />
              ความละเอียดภาพ
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              แนะนำตั้งค่า Bitrate 15–30 Mbps ที่ 1080p 60fps เพื่อความลื่นไหล
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-violet-400">
              <Volume2 className="h-4 w-4" />
              เสียงไมค์ / เกม
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              คลิกที่หน้าจอสตรีม 1 ครั้งหลังเข้าห้องเพื่อให้เบราว์เซอร์เปิดเสียงอัตโนมัติ
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-xl bg-slate-800 px-5 py-2 text-sm font-medium text-white transition hover:bg-slate-700"
          >
            เข้าใจแล้ว
          </button>
        </div>
      </div>
    </div>
  );
}
