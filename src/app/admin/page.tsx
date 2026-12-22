"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { SnowBackground } from "@/components/SnowBackground";

const SESSION_PIN_KEY = "jkhub_admin_pin_session_v1";

interface StatusPayload {
  ok?: boolean;
  queueFull: boolean;
  updatedAt: number;
  storageMode: "redis" | "memory";
  error?: string;
}

export default function AdminSwitchPage() {
  const [pinInput, setPinInput] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [verifiedPin, setVerifiedPin] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState("");

  const [queueFull, setQueueFull] = useState(false);
  const [storageMode, setStorageMode] = useState<"redis" | "memory">("memory");
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch(`/api/queue-full?_t=${Date.now()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as StatusPayload;
        setQueueFull(Boolean(data.queueFull));
        setStorageMode(data.storageMode || "memory");
        setUpdatedAt(data.updatedAt || null);
      }
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  // Restore active tab session PIN if already verified
  useEffect(() => {
    void fetchStatus();
    try {
      const savedPin = window.sessionStorage.getItem(SESSION_PIN_KEY);
      if (savedPin) {
        void (async () => {
          const res = await fetch("/api/queue-full", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin: savedPin, action: "verify" }),
          });
          if (res.ok) {
            const data = (await res.json()) as StatusPayload;
            setVerifiedPin(savedPin);
            setQueueFull(Boolean(data.queueFull));
            setStorageMode(data.storageMode || "memory");
            setUpdatedAt(data.updatedAt || null);
          } else {
            window.sessionStorage.removeItem(SESSION_PIN_KEY);
          }
        })();
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }, [fetchStatus]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    const clean = pinInput.trim();
    if (!clean) {
      setAuthError("กรุณากรอกรหัสผ่าน");
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch("/api/queue-full", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: clean, action: "verify" }),
      });
      const data = (await res.json()) as StatusPayload;
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "รหัสผ่านไม่ถูกต้อง");
        return;
      }

      setVerifiedPin(clean);
      setQueueFull(Boolean(data.queueFull));
      setStorageMode(data.storageMode || "memory");
      setUpdatedAt(data.updatedAt || null);
      setPinInput("");
      try {
        window.sessionStorage.setItem(SESSION_PIN_KEY, clean);
      } catch {
        // Ignore storage error
      }
    } catch {
      setAuthError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่");
    } finally {
      setVerifying(false);
    }
  }

  async function handleToggleSwitch() {
    if (!verifiedPin || saving) return;
    const nextValue = !queueFull;
    setSaving(true);
    setNotice(null);

    try {
      const res = await fetch("/api/queue-full", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pin: verifiedPin,
          action: "set",
          queueFull: nextValue,
        }),
      });
      const data = (await res.json()) as StatusPayload;
      if (!res.ok || !data.ok) {
        if (res.status === 401) {
          handleLock();
          setAuthError("เซสชันหมดอายุ กรุณากรอกรหัสผ่านใหม่");
          return;
        }
        setNotice(data.error || "บันทึกสถานะไม่สำเร็จ");
        return;
      }

      setQueueFull(Boolean(data.queueFull));
      setStorageMode(data.storageMode || "memory");
      setUpdatedAt(data.updatedAt || Date.now());
      setNotice(
        data.queueFull
          ? "เปิดโหมด 'วันนี้คิวเต็มแล้ว' เรียบร้อย! ลูกค้าที่กดเข้าเกมจะเด้งไปหน้าแจ้งคิวเต็มทันที"
          : "เปิดรับคิวปกติเรียบร้อย! ลูกค้าที่กดเข้าเกมจะเด้งไปหน้าห้องเล่นเกมตามปกติ"
      );
    } catch {
      setNotice("เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setSaving(false);
    }
  }

  function handleLock() {
    setVerifiedPin(null);
    setNotice(null);
    try {
      window.sessionStorage.removeItem(SESSION_PIN_KEY);
    } catch {
      // Ignore
    }
  }

  return (
    <div className="jk-lobby-bg relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10">
      <SnowBackground />

      <main className="relative z-10 w-full max-w-md">
        <div className="rounded-3xl border border-slate-400/20 bg-[#0b1120]/94 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] sm:p-8">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="font-pixel text-[10px] tracking-wider text-cyan-300">
                ADMIN CONTROL
              </div>
              <h1 className="mt-1.5 text-lg font-bold text-white">
                สวิตช์ปิดรับคิว (24 ชม.)
              </h1>
            </div>

            {verifiedPin ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                ปลดล็อกแล้ว
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
                <Lock className="h-3.5 w-3.5" />
                ล็อกด้วยรหัส
              </span>
            )}
          </div>

          {/* PIN Unlock Form */}
          {!verifiedPin ? (
            <form onSubmit={handleUnlock} className="mt-6 space-y-4">
              <p className="text-xs font-light leading-relaxed text-slate-300">
                กรอกรหัสผ่านแอดมินเพื่อเปิด/ปิดสวิตช์แจ้งคิวเต็มบน Vercel
                (ใช้งานได้ตลอด 24 ชม. แม้ปิดคอมที่บ้าน)
              </p>

              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="กรอกรหัสผ่านแอดมิน..."
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 pl-4 pr-11 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-white"
                  aria-label={showPin ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                >
                  {showPin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              {authError && (
                <p className="text-xs font-medium text-rose-400">{authError}</p>
              )}

              <button
                type="submit"
                disabled={verifying}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110 disabled:opacity-60"
              >
                {verifying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                {verifying ? "กำลังตรวจสอบ..." : "ปลดล็อกสวิตช์"}
              </button>

              <div className="pt-2 text-center">
                <Link
                  href="/"
                  className="text-xs text-slate-400 transition hover:text-slate-200"
                >
                  ← กลับหน้าแรก JKHub
                </Link>
              </div>
            </form>
          ) : (
            /* Unlocked Switch Panel */
            <div className="mt-6 space-y-5">
              {/* Storage Backend Indicator */}
              {storageMode === "redis" ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                    Upstash Redis เชื่อมต่อแล้ว (ซิงค์ทุกคน 24 ชม.)
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchStatus()}
                    disabled={loadingStatus}
                    className="rounded-lg p-1 text-emerald-300 transition hover:bg-emerald-500/20"
                    title="รีเฟรชสถานะ"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loadingStatus ? "animate-spin" : ""}`}
                    />
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
                  <div className="flex items-center gap-1.5 font-bold text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    ยังไม่ได้เชื่อมต่อ Upstash Redis ใน Vercel Storage
                  </div>
                  <p className="mt-1 text-[11px] text-amber-200/85">
                    กรุณาเชื่อมต่อ <strong>Upstash Redis (ฟรี)</strong> ที่ Vercel
                    Dashboard → Storage → Marketplace เพื่อให้สวิตช์ซิงค์ถาวรกับลูกค้าทุกเครื่อง
                  </p>
                </div>
              )}

              {/* Quick link to 24/7 Cloud Booking & Slip Admin */}
              <a
                href="/schedule?admin=1"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-3 text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/25"
              >
                📅 เปิดหน้าจัดการคิว 24 ชม. &amp; ตรวจสลิป (Cloud Admin)
                <ExternalLink className="h-4 w-4" />
              </a>

              {/* Main Switch Card */}
              <div
                className={`rounded-2xl border p-5 transition ${
                  queueFull
                    ? "border-rose-500/45 bg-rose-500/10"
                    : "border-emerald-500/35 bg-emerald-500/10"
                }`}
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-base font-bold text-white">
                      {queueFull
                        ? "🔴 โหมด: วันนี้คิวเต็มแล้ว"
                        : "🟢 โหมด: เปิดรับคิวปกติ"}
                    </div>
                    <p className="mt-1 text-xs font-light leading-relaxed text-slate-300">
                      {queueFull
                        ? "ลูกค้าที่กดเข้าห้องเล่นเกมจะถูกส่งไปหน้าแจ้งคิวเต็ม + ปุ่มติดต่อ Facebook"
                        : "ลูกค้าที่กดเข้าห้องเล่นเกมจะไปหน้าหลัก Home (jkhub.duckdns.org/home) — ออนไลน์ 24 ชม. แม้ปิดคอมเกม"}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={queueFull}
                    disabled={saving}
                    onClick={() => void handleToggleSwitch()}
                    className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-60 ${
                      queueFull
                        ? "border-rose-400/50 bg-rose-500"
                        : "border-slate-600 bg-slate-700"
                    }`}
                  >
                    <span
                      className={`inline-block h-7 w-7 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
                        queueFull ? "translate-x-[30px]" : "translate-x-[3px]"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Notice Feedback */}
              {notice && (
                <div className="flex items-start gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2.5 text-xs text-cyan-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                  <span>{notice}</span>
                </div>
              )}

              {/* Live Routing Destination */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
                <div className="font-medium text-slate-400">
                  ปลายทางเมื่อลูกค้ากด &quot;เข้าสู่ห้องเล่นเกม&quot; ตอนนี้:
                </div>
                <div
                  className={`mt-1.5 font-mono text-xs font-bold ${
                    queueFull ? "text-rose-300" : "text-emerald-300"
                  }`}
                >
                  {queueFull
                    ? "→ https://jkhub.duckdns.org/queue-full"
                    : "→ https://jkhub.duckdns.org/home"}
                </div>
                {updatedAt && (
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    อัปเดตล่าสุด:{" "}
                    {new Date(updatedAt).toLocaleTimeString("th-TH")}
                  </div>
                )}
              </div>

              {/* Quick Links & Lock */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4">
                <div className="flex items-center gap-2">
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                  >
                    หน้าแรก
                  </Link>
                  <Link
                    href="/queue-full"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-rose-200 transition hover:bg-slate-800"
                  >
                    ดูหน้าคิวเต็ม
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>

                <button
                  type="button"
                  onClick={handleLock}
                  className="rounded-xl px-3 py-2 text-xs text-slate-400 transition hover:bg-white/5 hover:text-white"
                >
                  ล็อกหน้าจอ
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
