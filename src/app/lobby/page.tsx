"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  ExternalLink,
  Gamepad2,
  HardDrive,
  Keyboard,
  Loader2,
  Lock,
  Power,
  RefreshCw,
  Settings2,
  Sparkles,
  Ticket,
  Trash2,
  User,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { SnowBackground } from "@/components/SnowBackground";
import { KeybindGuideModal } from "@/components/KeybindGuideModal";
import {
  WEBHOOK_METHOD_STORAGE_KEY,
  WEBHOOK_URL_STORAGE_KEY,
  WebhookSettingsModal,
} from "@/components/WebhookSettingsModal";
import { useHostStatus } from "@/hooks/useHostStatus";
import {
  TIME_PACKAGES,
  addQueueEntry,
  createQueueRepository,
  getMyTicketId,
  maskContact,
  normalizeQueueState,
  removeQueueEntry,
  setMyTicketId,
  type QueueEntry,
  type QueueState,
} from "@/lib/queue-store";

const STREAM_URL = (() => {
  const raw = (process.env.NEXT_PUBLIC_STREAM_URL || "").trim();
  if (raw && /^https:\/\/[a-z0-9.-]+/i.test(raw) && !/localhost|127\.0\.0\.1/i.test(raw)) {
    return raw.endsWith("/") ? raw : `${raw}/`;
  }
  return "https://play-jkhub.duckdns.org/";
})();

const JOYKEYHUB_ENV_URL = (process.env.NEXT_PUBLIC_JOYKEYHUB_URL || "").trim();
const JOYKEYHUB_FALLBACK_DRIVE_URL =
  "https://drive.google.com/uc?export=download&id=1PTZ_e1TuWDNx9uUE5L7M8OwLHeGI-M9K";

const DEFAULT_WAKE_WEBHOOK =
  (process.env.NEXT_PUBLIC_WAKE_WEBHOOK_URL || "").trim();

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatClockBkk(nowMs: number): string {
  const d = new Date(nowMs + 7 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} น.`;
}

function formatJoinedTime(ts: number): string {
  const d = new Date(ts + 7 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} น.`;
}

export default function LobbyPage() {
  const repo = useMemo(() => createQueueRepository(), []);
  const {
    status: hostStatus,
    latencyMs,
    lastChecked,
    isWaking,
    wakeSecondsElapsed,
    wakeProgress,
    triggerWakeState,
    recheckNow,
  } = useHostStatus(STREAM_URL);

  const [queueState, setQueueState] = useState<QueueState>({
    entries: [],
    updatedAt: Date.now(),
  });
  const [myTicketId, setMyTicketIdState] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [queueLoaded, setQueueLoaded] = useState(false);

  // Booking form fields
  const [playerName, setPlayerName] = useState("");
  const [contact, setContact] = useState("");
  const [selectedMinutes, setSelectedMinutes] = useState<number>(60);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Modals & notifications
  const [keybindOpen, setKeybindOpen] = useState(false);
  const [webhookOpen, setWebhookOpen] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(DEFAULT_WAKE_WEBHOOK);
  const [webhookMethod, setWebhookMethod] = useState<"POST" | "GET">("POST");
  const [wakeSending, setWakeSending] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showToast(msg: string, durationMs = 4000) {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), durationMs);
  }

  // Load saved webhook & ticket ID on mount
  useEffect(() => {
    setMyTicketIdState(getMyTicketId());
    try {
      const savedUrl = window.localStorage.getItem(WEBHOOK_URL_STORAGE_KEY);
      const savedMethod = window.localStorage.getItem(WEBHOOK_METHOD_STORAGE_KEY);
      if (savedUrl) setWebhookUrl(savedUrl);
      if (savedMethod === "GET" || savedMethod === "POST") {
        setWebhookMethod(savedMethod);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Load & subscribe to real-time queue (Firebase Firestore or LocalStorage fallback)
  useEffect(() => {
    let active = true;
    void repo.load().then((loaded) => {
      if (!active) return;
      const norm = normalizeQueueState(loaded, Date.now());
      setQueueState(norm.state);
      setQueueLoaded(true);
      if (norm.changed) {
        void repo.save(norm.state);
      }
    });

    const unsub = repo.subscribe((incoming) => {
      if (!active) return;
      const norm = normalizeQueueState(incoming, Date.now());
      setQueueState(norm.state);
      setQueueLoaded(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [repo]);

  // 1-second ticker for live countdowns & auto-advancing expired active sessions
  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setQueueState((prev) => {
        const norm = normalizeQueueState(prev, current);
        if (norm.changed) {
          void repo.save(norm.state);
          return norm.state;
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [repo]);

  const activeEntry: QueueEntry | null =
    queueState.entries.find((e) => e.status === "playing") || null;
  const waitingEntries: QueueEntry[] = queueState.entries.filter(
    (e) => e.status === "waiting"
  );

  const myEntry: QueueEntry | null = myTicketId
    ? queueState.entries.find((e) => e.id === myTicketId) || null
    : null;
  const myWaitingIndex = myEntry
    ? waitingEntries.findIndex((e) => e.id === myEntry.id)
    : -1;

  // Launch Game button unlocks ONLY when Host PC is Online AND it is your turn (status === "playing")
  const isMyTurn = Boolean(myEntry && myEntry.status === "playing");
  const canLaunchGame = hostStatus === "online" && isMyTurn;
  const joyKeyHubDownloadUrl =
    JOYKEYHUB_ENV_URL ||
    (hostStatus === "online"
      ? `${STREAM_URL}api/jkhub/download/JoyKeyHub.exe`
      : JOYKEYHUB_FALLBACK_DRIVE_URL);

  // Estimate remaining minutes ahead for each waiting slot
  const activeRemainMinutes = activeEntry?.endsAt
    ? Math.max(1, Math.ceil((activeEntry.endsAt - nowMs) / 60000))
    : 0;

  function estimateWaitMinutesForIndex(waitingIdx: number): number {
    let total = activeRemainMinutes;
    for (let i = 0; i < waitingIdx; i++) {
      total += waitingEntries[i]?.durationMinutes || 60;
    }
    return total;
  }

  async function handleJoinQueue(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const cleanName = playerName.trim();
    const cleanContact = contact.trim();

    if (!cleanName) {
      setFormError("กรุณากรอกชื่อเล่นของคุณ");
      return;
    }
    if (!cleanContact) {
      setFormError("กรุณากรอกช่องทางติดต่อ (เบอร์โทร / ไลน์ / ชื่อเฟซ)");
      return;
    }

    setSubmitting(true);
    try {
      const pkg = TIME_PACKAGES.find((p) => p.minutes === selectedMinutes);
      const latest = await repo.load();
      const { nextState, created } = addQueueEntry(
        latest,
        cleanName,
        cleanContact,
        selectedMinutes,
        pkg?.label
      );
      await repo.save(nextState);
      setQueueState(nextState);
      setMyTicketId(created.id);
      setMyTicketIdState(created.id);
      setPlayerName("");
      setContact("");
      showToast(
        created.status === "playing"
          ? `จองคิวสำเร็จ (${created.bookingCode}) — ถึงคิวคุณแล้ว! ${hostStatus === "online" ? "กดเข้าเล่นเกมจริงได้เลย" : "รอเครื่องโฮสต์ Online เพื่อเข้าเล่น"}`
          : `จองคิวสำเร็จ! รหัสบัตรคิว ${created.bookingCode} • ระบบอัปเดตคิวเรียลไทม์`,
        5500
      );
    } catch {
      setFormError("ไม่สามารถบันทึกคิวได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelTicket(entryId: string, label = "ยกเลิกคิว") {
    const latest = await repo.load();
    const nextState = removeQueueEntry(latest, entryId);
    await repo.save(nextState);
    setQueueState(nextState);
    if (entryId === myTicketId) {
      setMyTicketId(null);
      setMyTicketIdState(null);
    }
    showToast(`${label}เรียบร้อยแล้ว`);
  }

  async function handleWakeHost() {
    if (!webhookUrl) {
      setWebhookOpen(true);
      showToast("กรุณากรอก Webhook URL เพื่อใช้งานปุ่มแจ้งเตือน / ปลุกเครื่อง");
      return;
    }
    setWakeSending(true);
    try {
      const res = await fetch(webhookUrl, {
        method: webhookMethod,
        headers:
          webhookMethod === "POST"
            ? { "Content-Type": "application/json" }
            : undefined,
        body:
          webhookMethod === "POST"
            ? JSON.stringify({
                event: "jkhub_wake_request",
                content: `⚡ มีลูกค้ากดแจ้งเตือน/ปลุกเครื่องโฮสต์จากหน้า JKHub Lobby! (คิวทั้งหมด: ${queueState.entries.length} คิว)`,
                queueCount: queueState.entries.length,
                requester: myEntry?.playerName || "ลูกค้าหน้าร้าน",
                timestamp: new Date().toISOString(),
              })
            : undefined,
      });
      if (res.ok || res.status === 204) {
        triggerWakeState();
        showToast("ส่งคำสั่งปลุกเครื่อง / แจ้งแอดมินเรียบร้อย! กำลังรอเครื่องออนไลน์...", 5000);
      } else {
        showToast(`ส่งคำสั่งไม่สำเร็จ (HTTP ${res.status}) — ตรวจสอบ Webhook URL`);
      }
    } catch {
      // Some WoL webhooks lack CORS headers even though the trigger succeeded
      triggerWakeState();
      showToast("ส่งคำสั่งปลุกเครื่องแล้ว กำลังเช็กสถานะอัตโนมัติทุก 5 วินาที...", 4500);
    } finally {
      setWakeSending(false);
    }
  }

  function handleSaveWebhook(url: string, method: "POST" | "GET") {
    setWebhookUrl(url);
    setWebhookMethod(method);
    try {
      window.localStorage.setItem(WEBHOOK_URL_STORAGE_KEY, url);
      window.localStorage.setItem(WEBHOOK_METHOD_STORAGE_KEY, method);
    } catch {
      // Ignore storage errors
    }
    showToast("บันทึกการตั้งค่า Webhook สำเร็จ!");
  }

  return (
    <div className="jk-lobby-bg relative min-h-dvh overflow-x-hidden pb-20 text-slate-100">
      <SnowBackground />

      {/* Ambient Glow Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="jk-orb absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-blue-500/15 blur-[120px]" />
        <div
          className="jk-orb absolute bottom-0 right-1/4 h-80 w-80 rounded-full bg-emerald-500/12 blur-[120px]"
          style={{ animationDelay: "2.2s" }}
        />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 sm:pt-7">
        {/* Top Navbar */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-400/15 bg-[#0b1120]/85 px-4 py-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:px-5">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 transition hover:border-blue-400/40 hover:text-white"
              aria-label="กลับหน้าแรก"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-500 to-violet-600 shadow-[0_6px_18px_rgba(59,130,246,0.35)]">
              <Gamepad2 className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                  JKHub Lobby &amp; จองคิว 24 ชม.
                </h1>
                <span
                  className={`hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:inline-flex ${
                    repo.mode === "firebase"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                      : "border-sky-500/30 bg-sky-500/10 text-sky-300"
                  }`}
                >
                  {repo.mode === "firebase" ? (
                    <>
                      <Cloud className="h-3 w-3" /> Firestore Real-time
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3 w-3" /> LocalStorage Mode
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-400 tabular-nums">
                เวลาปัจจุบัน {formatClockBkk(nowMs)} • จองคิวได้แม้เครื่องกำลังพัก
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setKeybindOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/75 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-white"
            >
              <Keyboard className="h-3.5 w-3.5 text-cyan-400" />
              คู่มือปุ่มกด
            </button>
            <a
              href={joyKeyHubDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download="JoyKeyHub.exe"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/35 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 hover:text-white"
            >
              <Download className="h-3.5 w-3.5 text-indigo-300" />
              JoyKeyHub.exe
            </a>
            <button
              type="button"
              onClick={() => setWebhookOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/75 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
              title="ตั้งค่าปุ่มแจ้งเตือน / ปลุกเครื่องโฮสต์"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ตั้งค่าปลุกเครื่อง</span>
            </button>
          </div>
        </header>

        {/* SECTION 1: Host PC Live Status Banner (Auto-poll every 5s, non-blocking) */}
        <section
          className={`mb-6 rounded-2xl border p-4 shadow-[0_16px_42px_rgba(0,0,0,0.45)] backdrop-blur-xl transition sm:p-5 ${
            hostStatus === "online"
              ? "border-emerald-500/35 bg-gradient-to-r from-emerald-950/60 via-[#0b1420]/90 to-[#0b1120]/90"
              : hostStatus === "standby"
                ? "border-amber-500/40 bg-gradient-to-r from-amber-950/45 via-[#131522]/90 to-[#0b1120]/90"
                : "border-slate-700/60 bg-[#0b1120]/85"
          }`}
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex items-start gap-3.5">
              <div
                className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                  hostStatus === "online"
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-400"
                    : hostStatus === "standby"
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                      : "border-sky-400/30 bg-sky-500/10 text-sky-300"
                }`}
              >
                {hostStatus === "online" ? (
                  <Wifi className="h-5 w-5" />
                ) : hostStatus === "standby" ? (
                  <WifiOff className="h-5 w-5" />
                ) : (
                  <Loader2 className="h-5 w-5 animate-spin" />
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {hostStatus === "online" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                      เครื่องพร้อมเล่น (Online)
                    </span>
                  ) : hostStatus === "standby" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
                      เครื่องกำลังพัก (Standby) — จองคิวไว้ล่วงหน้าได้
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-200">
                      กำลังตรวจสอบสถานะเครื่องโฮสต์...
                    </span>
                  )}

                  {latencyMs !== null && hostStatus === "online" && (
                    <span className="rounded-full bg-slate-900/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 tabular-nums">
                      Ping {latencyMs} ms
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-xs leading-relaxed text-slate-300/85 sm:text-sm">
                  {hostStatus === "online"
                    ? "เซิร์ฟเวอร์เกม play-jkhub.duckdns.org ออนไลน์ปกติ — เมื่อถึงคิวของคุณ ปุ่มเข้าเล่นเกมจริงจะปลดล็อกให้ทันที"
                    : hostStatus === "standby"
                      ? "เครื่องโฮสต์กำลังพักอยู่ แต่ลูกค้าสามารถลงชื่อจองคิวล่วงหน้าด้านล่างได้ตลอด 24 ชม. หรือกดปุ่มแจ้งเตือน/ปลุกเครื่อง"
                      : "กำลังเช็กสัญญาณจาก play-jkhub.duckdns.org อัตโนมัติทุก 5 วินาที (ไม่ค้างหน้าเว็บ)"}
                </p>

                {lastChecked && (
                  <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                    เช็กล่าสุด: {formatClockBkk(lastChecked.getTime())} (อัปเดตอัตโนมัติทุก 5 วินาที)
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {hostStatus === "standby" && (
                <button
                  type="button"
                  onClick={() => void handleWakeHost()}
                  disabled={wakeSending}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-[0_8px_22px_rgba(245,158,11,0.3)] transition hover:brightness-110 disabled:opacity-60 sm:flex-initial sm:text-sm"
                >
                  {wakeSending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Power className="h-4 w-4" />
                  )}
                  {isWaking
                    ? `กำลังปลุกเครื่อง... (${wakeSecondsElapsed}s)`
                    : "แจ้งเตือน / ปลุกเครื่อง"}
                </button>
              )}

              <button
                type="button"
                onClick={() => void recheckNow()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                เช็กใหม่
              </button>
            </div>
          </div>

          {isWaking && hostStatus === "standby" && (
            <div className="mt-4 rounded-xl border border-amber-500/25 bg-black/30 p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-amber-200">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <BellRing className="h-3.5 w-3.5 animate-bounce" />
                  ส่งคำสั่งปลุกเครื่องแล้ว — รอคอมโฮสต์เปิดและเชื่อมต่ออัตโนมัติ
                </span>
                <span className="font-bold tabular-nums">{wakeProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-700"
                  style={{ width: `${wakeProgress}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* SECTION 2: Launch Game Gate + PC Companion Tools */}
        <section className="mb-6 rounded-2xl border border-slate-400/15 bg-[#0b1120]/85 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-300">
                <Sparkles className="h-3.5 w-3.5" />
                ห้องเข้าเล่นเกมจริง (Stream Launch Gate)
              </div>
              {myEntry ? (
                <>
                  <h2 className="text-lg font-bold text-white sm:text-xl">
                    บัตรคิวของคุณ:{" "}
                    <span className="font-mono text-emerald-300">
                      {myEntry.bookingCode}
                    </span>{" "}
                    · {myEntry.playerName} ({myEntry.packageLabel})
                  </h2>
                  <p className="text-xs text-slate-300/85 sm:text-sm">
                    {canLaunchGame ? (
                      <span className="font-semibold text-emerald-300">
                        ✓ เครื่องโฮสต์ Online และถึงคิวของคุณแล้ว! กดปุ่มสีเขียวเพื่อเข้าเล่นเกมจริงได้ทันที
                      </span>
                    ) : isMyTurn && hostStatus !== "online" ? (
                      <span className="text-amber-200">
                        ถึงคิวของคุณแล้ว แต่เครื่องโฮสต์กำลังพัก (Standby) — ปุ่มเข้าเล่นจะปลดล็อกอัตโนมัติทันทีที่เครื่อง Online
                      </span>
                    ) : (
                      <span>
                        สถานะ: รอคิวลำดับที่{" "}
                        <strong className="text-amber-300">
                          #{myWaitingIndex + 1}
                        </strong>{" "}
                        (รอประมาณ ~
                        {estimateWaitMinutesForIndex(Math.max(0, myWaitingIndex))}{" "}
                        นาที) — ปุ่มจะปลดล็อกอัตโนมัติเมื่อถึงคิว
                      </span>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-bold text-white sm:text-xl">
                    จองคิวด้านล่างเพื่อปลดล็อกปุ่มเข้าเล่นเกมจริง
                  </h2>
                  <p className="text-xs text-slate-400 sm:text-sm">
                    ปุ่มเข้าเล่นเกมจริงจะปลดล็อกเมื่อ{" "}
                    <strong className="text-slate-200">เครื่องโฮสต์ Online</strong>{" "}
                    และ{" "}
                    <strong className="text-slate-200">ถึงคิวของคุณแล้ว</strong>{" "}
                    เท่านั้น
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              {canLaunchGame ? (
                <a
                  href={STREAM_URL}
                  className="jk-btn-play inline-flex items-center justify-center gap-2.5 rounded-2xl px-7 py-3.5 text-sm font-bold sm:text-base"
                >
                  <span className="relative z-10 inline-flex items-center gap-2.5">
                    <Gamepad2 className="h-5 w-5" />
                    เข้าเล่นเกมจริง (Launch Game)
                    <ExternalLink className="h-4 w-4" />
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-900/90 px-6 py-3.5 text-sm font-semibold text-slate-400"
                >
                  <Lock className="h-4 w-4 text-slate-500" />
                  {hostStatus !== "online"
                    ? "เข้าเล่นเกมจริง (รอเครื่อง Online)"
                    : !myEntry
                      ? "เข้าเล่นเกมจริง (กรุณาจองคิวก่อน)"
                      : `เข้าเล่นเกมจริง (รออีก ${myWaitingIndex + 1} คิว)`}
                </button>
              )}

              <div className="flex items-center gap-2">
                <a
                  href={joyKeyHubDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download="JoyKeyHub.exe"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-500/35 bg-indigo-500/15 px-4 py-3 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 hover:text-white sm:flex-initial"
                >
                  <Download className="h-4 w-4" />
                  โหลด JoyKeyHub (PC)
                </a>
                <button
                  type="button"
                  onClick={() => setKeybindOpen(true)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-3 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:text-white sm:flex-initial"
                >
                  <Keyboard className="h-4 w-4 text-cyan-400" />
                  คู่มือปุ่มกด
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: 2-Column Booking Form + Real-time Queue Board */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Queue Booking Form */}
          <section className="rounded-2xl border border-slate-400/15 bg-[#0b1120]/85 p-5 shadow-[0_16px_42px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-6 lg:col-span-5">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400">
                <Ticket className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">
                  ฟอร์มจองคิวเล่นเกม
                </h2>
                <p className="text-xs text-slate-400">
                  กรอกข้อมูลเพื่อรับบัตรคิวได้ตลอด 24 ชม.
                </p>
              </div>
            </div>

            {myEntry ? (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    คุณมีบัตรคิวในระบบแล้ว
                  </span>
                  <span className="rounded-lg bg-slate-950/70 px-2.5 py-1 font-mono text-xs font-bold text-emerald-300">
                    {myEntry.bookingCode}
                  </span>
                </div>
                <div className="mt-3 space-y-1.5 text-sm text-slate-200">
                  <div>
                    <span className="text-slate-400">ชื่อเล่น:</span>{" "}
                    <strong>{myEntry.playerName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">ช่องทางติดต่อ:</span>{" "}
                    <span>{myEntry.contact}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">แพ็กเกจ:</span>{" "}
                    <strong className="text-blue-300">
                      {myEntry.packageLabel} ({myEntry.durationMinutes} นาที)
                    </strong>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCancelTicket(
                        myEntry.id,
                        myEntry.status === "playing"
                          ? "จบการเล่นและคืนคิว"
                          : "ยกเลิกคิว"
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {myEntry.status === "playing"
                      ? "เล่นเสร็จแล้ว / ส่งคิวถัดไป"
                      : "ยกเลิกบัตรคิวนี้"}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleJoinQueue} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    ชื่อเล่น (Nickname) <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      maxLength={32}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="เช่น บอล, อาร์ต, นัท"
                      className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 py-3 pl-10 pr-3.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    ช่องทางติดต่อ (เบอร์โทร / Line ID / ชื่อเฟซ){" "}
                    <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="เช่น 081-234-5678 หรือ Line: @name หรือ FB: ..."
                    className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 px-3.5 py-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    หน้าตารางคิวจะซ่อนข้อมูลติดต่อบางส่วนเพื่อความเป็นส่วนตัว
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-300">
                    เลือกแพ็กเกจเวลา
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {TIME_PACKAGES.map((pkg) => {
                      const active = selectedMinutes === pkg.minutes;
                      return (
                        <button
                          key={pkg.minutes}
                          type="button"
                          onClick={() => setSelectedMinutes(pkg.minutes)}
                          className={`flex flex-col items-center rounded-xl border px-2.5 py-3 text-center transition ${
                            active
                              ? "border-emerald-400/70 bg-emerald-500/15 text-white shadow-[0_0_20px_rgba(16,185,129,0.18)]"
                              : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600"
                          }`}
                        >
                          <span
                            className={`mb-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              active
                                ? "bg-emerald-400 text-slate-950"
                                : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {pkg.badge}
                          </span>
                          <span className="text-base font-bold tabular-nums">
                            {pkg.label}
                          </span>
                          <span className="mt-0.5 text-[10px] text-slate-400">
                            {pkg.minutes} นาที
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {formError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="jk-btn-play inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-bold disabled:opacity-60"
                >
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Ticket className="h-4 w-4" />
                    )}
                    {submitting
                      ? "กำลังจองคิว..."
                      : `ยืนยันจองคิว (${selectedMinutes / 60} ชม.)`}
                  </span>
                </button>
              </form>
            )}
          </section>

          {/* Right Column: Live Real-time Queue Board */}
          <section className="rounded-2xl border border-slate-400/15 bg-[#0b1120]/85 p-5 shadow-[0_16px_42px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-6 lg:col-span-7">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">
                    ตารางคิวแบบเรียลไทม์
                  </h2>
                  <p className="text-xs text-slate-400">
                    กำลังเล่น {activeEntry ? 1 : 0} คิว • รอคิว{" "}
                    {waitingEntries.length} คิว
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/80 px-3 py-1 text-[11px] font-medium text-slate-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                อัปเดตสดอัตโนมัติ
              </span>
            </div>

            {!queueLoaded ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                กำลังโหลดตารางคิว...
              </div>
            ) : (
              <div className="space-y-5">
                {/* Now Playing */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-emerald-300">
                    <span>● กำลังเล่นอยู่ (Now Playing)</span>
                    {activeEntry?.endsAt && (
                      <span className="inline-flex items-center gap-1 font-mono text-emerald-300 tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        เหลือ {formatCountdown(activeEntry.endsAt - nowMs)}
                      </span>
                    )}
                  </div>

                  {activeEntry ? (
                    <div
                      className={`rounded-2xl border p-4 ${
                        activeEntry.id === myTicketId
                          ? "border-emerald-400/60 bg-emerald-500/12 shadow-[0_0_24px_rgba(16,185,129,0.16)]"
                          : "border-emerald-500/30 bg-slate-900/75"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/20 text-base font-bold text-emerald-300">
                            P1
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-bold text-white">
                                {activeEntry.playerName}
                              </span>
                              <span className="rounded-md bg-slate-950/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                                {activeEntry.bookingCode}
                              </span>
                              {activeEntry.id === myTicketId && (
                                <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                                  คิวของคุณ
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-400">
                              แพ็กเกจ{" "}
                              <strong className="text-slate-200">
                                {activeEntry.packageLabel}
                              </strong>{" "}
                              • ติดต่อ: {maskContact(activeEntry.contact)} •
                              จองเมื่อ {formatJoinedTime(activeEntry.joinedAt)}
                            </div>
                          </div>
                        </div>

                        {activeEntry.endsAt && (
                          <div className="rounded-xl border border-emerald-500/30 bg-slate-950/75 px-3.5 py-2 text-right tabular-nums">
                            <div className="text-[10px] text-slate-400">
                              เวลาคงเหลือ
                            </div>
                            <div className="text-lg font-bold text-emerald-300">
                              {formatCountdown(activeEntry.endsAt - nowMs)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/50 px-4 py-7 text-center text-sm text-slate-400">
                      ยังไม่มีผู้เล่นในห้องขณะนี้ — ลงชื่อจองคิวด้านซ้ายเพื่อรับคิวแรกได้ทันที!
                    </div>
                  )}
                </div>

                {/* Waiting Queue List */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-300">
                    <span>⏳ คิวที่รออยู่ (Waiting Queue)</span>
                    <span className="tabular-nums text-slate-400">
                      {waitingEntries.length} รายการ
                    </span>
                  </div>

                  {waitingEntries.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800/90 bg-slate-950/40 px-4 py-6 text-center text-xs text-slate-500">
                      ยังไม่มีคิวรอต่อท้าย — จองตอนนี้ได้ต่อคิวถัดไปทันที
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {waitingEntries.map((entry, idx) => {
                        const isMine = entry.id === myTicketId;
                        const estMin = estimateWaitMinutesForIndex(idx);
                        return (
                          <div
                            key={entry.id}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${
                              isMine
                                ? "border-blue-400/55 bg-blue-500/12"
                                : "border-slate-800 bg-slate-900/65"
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-950 font-mono text-xs font-bold text-amber-300">
                                #{idx + 1}
                              </div>
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-white">
                                    {entry.playerName}
                                  </span>
                                  <span className="rounded bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                                    {entry.bookingCode}
                                  </span>
                                  {isMine && (
                                    <span className="rounded-full bg-blue-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                                      คิวของคุณ
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-400">
                                  แพ็กเกจ {entry.packageLabel} • ติดต่อ:{" "}
                                  {maskContact(entry.contact)} • จอง{" "}
                                  {formatJoinedTime(entry.joinedAt)}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 tabular-nums">
                                รอ ~{estMin} นาที
                              </span>
                              {isMine && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCancelTicket(entry.id, "ยกเลิกคิว")
                                  }
                                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 transition hover:bg-rose-500/20"
                                  title="ยกเลิกคิวนี้"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Modals */}
      <KeybindGuideModal
        open={keybindOpen}
        onClose={() => setKeybindOpen(false)}
      />
      <WebhookSettingsModal
        open={webhookOpen}
        onClose={() => setWebhookOpen(false)}
        webhookUrl={webhookUrl}
        webhookMethod={webhookMethod}
        onSave={handleSaveWebhook}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 w-[min(92vw,480px)] -translate-x-1/2 rounded-2xl border border-blue-400/40 bg-[#0b1326]/95 px-4 py-3 text-center text-xs font-semibold text-blue-100 shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:text-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
