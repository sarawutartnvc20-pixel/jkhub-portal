"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Clock,
  Download,
  ExternalLink,
  Gamepad2,
  Keyboard,
  Loader2,
  Power,
  RefreshCw,
  Server,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Webhook,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useHostStatus } from "@/hooks/useHostStatus";
import {
  QueueEntry,
  QueueState,
  addQueueEntry,
  advanceQueue,
  getMyTicketId,
  normalizeQueueState,
  queueRepo,
  removeQueueEntry,
  setMyTicketId,
} from "@/lib/queue-store";
import { KeybindGuideModal } from "@/components/KeybindGuideModal";
import {
  WEBHOOK_METHOD_STORAGE_KEY,
  WEBHOOK_URL_STORAGE_KEY,
  WebhookSettingsModal,
} from "@/components/WebhookSettingsModal";

const STREAM_URL =
  process.env.NEXT_PUBLIC_STREAM_URL || "https://play-jkhub.duckdns.org";
const JOYKEYHUB_URL =
  process.env.NEXT_PUBLIC_JOYKEYHUB_URL ||
  `${STREAM_URL.replace(/\/+$/, "")}/downloads/JoyKeyHub.exe`;
const ENV_WEBHOOK_URL = process.env.NEXT_PUBLIC_WAKE_WEBHOOK_URL || "";

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getWakeStageLabel(seconds: number): string {
  if (seconds < 10) return "กำลังส่งสัญญาณปลุกเครื่อง (Wake-on-LAN / Webhook)...";
  if (seconds < 25) return "เครื่องกำลังบูตระบบ Windows...";
  if (seconds < 40) return "กำลังเปิด Moonlight-Web และ Caddy HTTPS...";
  return "กำลังตรวจสอบการเชื่อมต่อกับเครื่องโฮสต์...";
}

export default function HomePage() {
  const {
    status,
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
    updatedAt: 0,
  });
  const [myTicketId, setMyTicketState] = useState<string | null>(null);
  const [now, setNow] = useState<number>(Date.now());

  const [playerName, setPlayerName] = useState("");
  const [bookingCode, setBookingCode] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const [webhookUrl, setWebhookUrl] = useState<string>(ENV_WEBHOOK_URL);
  const [webhookMethod, setWebhookMethod] = useState<"POST" | "GET">("POST");
  const [wakeMessage, setWakeMessage] = useState<string | null>(null);
  const [isSendingWake, setIsSendingWake] = useState(false);

  const [keybindOpen, setKeybindOpen] = useState(false);
  const [webhookOpen, setWebhookOpen] = useState(false);

  // Load initial queue & webhook settings from localStorage
  useEffect(() => {
    const loaded = queueRepo.load();
    const { state: normalized, changed } = normalizeQueueState(loaded);
    if (changed) {
      queueRepo.save(normalized);
    }
    setQueueState(normalized);
    setMyTicketState(getMyTicketId());

    const savedUrl = window.localStorage.getItem(WEBHOOK_URL_STORAGE_KEY);
    if (savedUrl !== null) {
      setWebhookUrl(savedUrl);
    }
    const savedMethod = window.localStorage.getItem(WEBHOOK_METHOD_STORAGE_KEY);
    if (savedMethod === "GET" || savedMethod === "POST") {
      setWebhookMethod(savedMethod);
    }

    const unsub = queueRepo.subscribe((next) => {
      setQueueState(next);
    });
    return unsub;
  }, []);

  // 1-second ticker for session countdown & auto-advance
  useEffect(() => {
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      setQueueState((prev) => {
        const { state: normalized, changed } = normalizeQueueState(
          prev,
          current
        );
        if (changed) {
          queueRepo.save(normalized);
        }
        return normalized;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const activeEntry: QueueEntry | undefined = useMemo(
    () => queueState.entries.find((e) => e.status === "playing"),
    [queueState.entries]
  );

  const waitingEntries: QueueEntry[] = useMemo(
    () => queueState.entries.filter((e) => e.status === "waiting"),
    [queueState.entries]
  );

  const myEntry: QueueEntry | undefined = useMemo(
    () => queueState.entries.find((e) => e.id === myTicketId),
    [queueState.entries, myTicketId]
  );

  const isMyTurn = Boolean(
    myEntry && activeEntry && myEntry.id === activeEntry.id
  );
  const canEnterRoom = status === "online" && (isMyTurn || queueState.entries.length === 0);

  const remainingMs = activeEntry?.endsAt
    ? Math.max(0, activeEntry.endsAt - now)
    : 0;
  const totalMs = activeEntry ? activeEntry.durationMinutes * 60 * 1000 : 1;
  const sessionProgress = activeEntry
    ? Math.min(100, Math.max(0, ((totalMs - remainingMs) / totalMs) * 100))
    : 0;

  const handleJoinQueue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) {
      setFormNotice("กรุณากรอกชื่อผู้เล่นก่อนเข้าคิว");
      return;
    }

    const { nextState, created } = addQueueEntry(
      queueState,
      playerName,
      bookingCode,
      durationMinutes
    );
    queueRepo.save(nextState);
    setQueueState(nextState);
    setMyTicketId(created.id);
    setMyTicketState(created.id);
    setPlayerName("");
    setBookingCode("");
    setFormNotice(
      created.status === "playing"
        ? `ลงชื่อสำเร็จ! ถึงคิวของคุณแล้ว (รหัส ${created.bookingCode})`
        : `เข้าคิวสำเร็จ! รหัสจองของคุณคือ ${created.bookingCode}`
    );
  };

  const handleRemoveEntry = (id: string) => {
    const nextState = removeQueueEntry(queueState, id);
    queueRepo.save(nextState);
    setQueueState(nextState);
    if (id === myTicketId) {
      setMyTicketId(null);
      setMyTicketState(null);
    }
  };

  const handleNextTurn = () => {
    const nextState = advanceQueue(queueState);
    queueRepo.save(nextState);
    setQueueState(nextState);
  };

  const handleWakeHost = async () => {
    if (isSendingWake) return;
    setWakeMessage(null);

    if (!webhookUrl.trim()) {
      setWebhookOpen(true);
      setWakeMessage("กรุณาใส่ลิงก์ Webhook / Wake-on-LAN ก่อนสั่งปลุกเครื่อง");
      return;
    }

    setIsSendingWake(true);
    triggerWakeState();

    try {
      const res = await fetch(webhookUrl.trim(), {
        method: webhookMethod,
        headers:
          webhookMethod === "POST"
            ? { "Content-Type": "application/json" }
            : undefined,
        body:
          webhookMethod === "POST"
            ? JSON.stringify({
                event: "jkhub_wake_request",
                content: `⚡ มีผู้เล่นกดปลุกเครื่อง JKHub (${new Date().toLocaleTimeString("th-TH")})`,
                streamUrl: STREAM_URL,
                requestedAt: new Date().toISOString(),
              })
            : undefined,
      });
      if (res.ok || res.status === 204) {
        setWakeMessage("ส่งคำสั่งปลุกเครื่องแล้ว! กำลังรอเครื่องเปิด (~30-60 วินาที)");
      } else {
        setWakeMessage(
          `ส่งสัญญาณแล้ว (HTTP ${res.status}) — กำลังรอเครื่องตอบสนอง...`
        );
      }
    } catch {
      setWakeMessage(
        "ส่งคำสั่งปลุกเครื่องแล้ว (กำลังรอเครื่องเปิด ~30-60 วินาที)"
      );
    } finally {
      setIsSendingWake(false);
    }
  };

  const handleSaveWebhook = (url: string, method: "POST" | "GET") => {
    setWebhookUrl(url);
    setWebhookMethod(method);
    window.localStorage.setItem(WEBHOOK_URL_STORAGE_KEY, url);
    window.localStorage.setItem(WEBHOOK_METHOD_STORAGE_KEY, method);
    setWakeMessage("บันทึกการตั้งค่า Webhook เรียบร้อยแล้ว");
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#07090f] text-slate-100">
      {/* Subtle Ambient Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
        <div className="absolute top-1/3 -right-32 h-96 w-96 rounded-full bg-violet-600/10 blur-[120px]" />
      </div>

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#07090f]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-violet-600 shadow-lg shadow-cyan-500/20">
              <Gamepad2 className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                  JKHub Cloud Gaming
                </h1>
                <span className="hidden rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300 sm:inline-block">
                  24/7 Portal
                </span>
              </div>
              <p className="text-xs text-slate-400">
                ระบบคิวออนไลน์ &amp; ตรวจสอบสถานะเครื่องสตรีมเกม
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Status Pill */}
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                status === "online"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : status === "standby"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    : "border-slate-700 bg-slate-800/70 text-slate-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  status === "online"
                    ? "animate-pulse bg-emerald-400"
                    : status === "standby"
                      ? "bg-amber-400"
                      : "animate-ping bg-slate-400"
                }`}
              />
              {status === "online"
                ? `พร้อมเล่น (Online)${latencyMs ? ` • ${latencyMs}ms` : ""}`
                : status === "standby"
                  ? "เครื่องกำลังพัก (Standby)"
                  : "กำลังตรวจสอบ..."}
            </div>

            <button
              onClick={() => setKeybindOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
            >
              <Keyboard className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Keybind Guide</span>
            </button>

            <button
              onClick={() => setWebhookOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
              title="ตั้งค่า Webhook URL สำหรับปลุกเครื่อง"
            >
              <Webhook className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">ตั้งค่าปลุกเครื่อง</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Section 1: Host Status Dashboard */}
        <section className="rounded-2xl border border-slate-800/90 bg-[#0d121f]/90 p-5 shadow-xl sm:p-6">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <Server className="h-4 w-4 text-cyan-400" />
                <span>เครื่องโฮสต์สตรีมเกม:</span>
                <code className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 font-mono text-cyan-300">
                  {STREAM_URL.replace(/^https?:\/\//, "")}
                </code>
                <button
                  onClick={() => void recheckNow()}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-slate-400 transition hover:bg-slate-800 hover:text-white"
                  title="เช็กสถานะทันที"
                >
                  <RefreshCw className="h-3 w-3" />
                  เช็กทุก 5 วิ
                  {lastChecked &&
                    ` (${lastChecked.toLocaleTimeString("th-TH")})`}
                </button>
              </div>

              {status === "online" ? (
                <div>
                  <h2 className="flex items-center gap-2.5 text-2xl font-bold text-emerald-400 sm:text-3xl">
                    <Wifi className="h-7 w-7" />
                    พร้อมเล่น (Online)
                  </h2>
                  <p className="mt-1 text-sm text-slate-300">
                    เครื่องโฮสต์เปิดใช้งานอยู่และพร้อมเชื่อมต่อผ่าน Moonlight-Web
                    ทันที
                  </p>
                </div>
              ) : (
                <div>
                  <h2 className="flex items-center gap-2.5 text-2xl font-bold text-amber-400 sm:text-3xl">
                    <WifiOff className="h-7 w-7" />
                    {status === "checking"
                      ? "กำลังตรวจสอบสถานะเครื่องโฮสต์..."
                      : "เครื่องกำลังพัก (Standby)"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    ขณะนี้เครื่อง PC โฮสต์ปิดอยู่
                    สามารถกดปุ่มด้านขวาเพื่อส่งสัญญาณปลุกเครื่องหรือแจ้งแอดมินเปิดเครื่องได้
                  </p>
                </div>
              )}
            </div>

            {/* Action Area */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              {status === "online" ? (
                <a
                  href={STREAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold transition ${
                    canEnterRoom
                      ? "animate-pulse-glow bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                      : "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  }`}
                >
                  <Gamepad2 className="h-5 w-5" />
                  เข้าสู่ห้องเล่นเกม
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : (
                <button
                  onClick={() => void handleWakeHost()}
                  disabled={isSendingWake}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-orange-400 disabled:opacity-60"
                >
                  {isSendingWake ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Power className="h-5 w-5" />
                  )}
                  ปลุกเครื่อง / แจ้งแอดมินเปิดเครื่อง
                </button>
              )}

              <a
                href={JOYKEYHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3.5 text-sm font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:bg-slate-800"
              >
                <Download className="h-4 w-4 text-cyan-400" />
                ดาวน์โหลด JoyKeyHub.exe
              </a>
            </div>
          </div>

          {/* Waking Animation Progress (~30-60 seconds) */}
          {status !== "online" && isWaking && (
            <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 font-semibold text-amber-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {getWakeStageLabel(wakeSecondsElapsed)}
                </span>
                <span className="font-mono text-amber-200">
                  {wakeSecondsElapsed}s / ~45s ({wakeProgress}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-400 to-emerald-400 transition-all duration-700"
                  style={{ width: `${wakeProgress}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                ระบบจะตรวจสอบสถานะอัตโนมัติทุก 5 วินาที และเปลี่ยนเป็น
                &quot;พร้อมเล่น (Online)&quot; ทันทีเมื่อเครื่องพร้อม
              </p>
            </div>
          )}

          {wakeMessage && !isWaking && status !== "online" && (
            <p className="mt-3 text-xs text-amber-300">{wakeMessage}</p>
          )}
        </section>

        {/* Section 2: Queue & Session Timer */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Active Session & My Turn Card */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-slate-800/90 bg-[#0d121f]/90 p-5 shadow-xl sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <Activity className="h-5 w-5 text-cyan-400" />
                  ผู้เล่นที่กำลังใช้งานอยู่
                </h3>
                {activeEntry && (
                  <button
                    onClick={handleNextTurn}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800"
                    title="จบรอบปัจจุบันและเรียกคิวถัดไป"
                  >
                    <SkipForward className="h-3 w-3" />
                    คิวถัดไป
                  </button>
                )}
              </div>

              {activeEntry ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-400">ผู้เล่นปัจจุบัน</p>
                        <p className="text-xl font-bold text-white">
                          {activeEntry.playerName}
                        </p>
                      </div>
                      <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-cyan-300">
                        {activeEntry.bookingCode}
                      </span>
                    </div>

                    <div className="mt-4 flex items-end justify-between">
                      <div>
                        <p className="text-xs text-slate-400">เวลาที่เหลือ</p>
                        <p className="font-mono text-3xl font-extrabold tracking-tight text-cyan-300">
                          {formatCountdown(remainingMs)}
                        </p>
                      </div>
                      <span className="text-xs text-slate-400">
                        รอบละ {activeEntry.durationMinutes} นาที
                      </span>
                    </div>

                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-violet-500 transition-all duration-1000"
                        style={{ width: `${100 - sessionProgress}%` }}
                      />
                    </div>
                  </div>

                  {/* Turn Notification / Launch Button */}
                  {isMyTurn && (
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                      <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                        <Sparkles className="h-4 w-4" />
                        ถึงคิวของคุณแล้ว!
                      </div>
                      <p className="mt-1 text-xs text-slate-300">
                        {status === "online"
                          ? "เครื่องโฮสต์ออนไลน์พร้อมเล่น กดปุ่มด้านล่างเพื่อเข้าห้องเล่นเกมได้เลย"
                          : "เครื่องโฮสต์ยังอยู่ในโหมดพัก กรุณากดปลุกเครื่องด้านบนก่อนเข้าเล่น"}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {status === "online" && (
                          <a
                            href={STREAM_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                          >
                            <Gamepad2 className="h-4 w-4" />
                            เข้าสู่ห้องเล่นเกม
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <a
                          href={JOYKEYHUB_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                        >
                          <Download className="h-3.5 w-3.5 text-cyan-400" />
                          JoyKeyHub.exe
                        </a>
                        <button
                          onClick={() => setKeybindOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                        >
                          <Keyboard className="h-3.5 w-3.5 text-violet-400" />
                          Keybind Guide
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center">
                  <Clock className="mx-auto mb-2 h-8 w-8 text-slate-500" />
                  <p className="text-sm font-medium text-slate-300">
                    ยังไม่มีผู้เล่นกำลังใช้งาน
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    ลงชื่อจองคิวทางด้านขวาเพื่อเริ่มนับเวลาเล่นทันที
                  </p>
                </div>
              )}
            </section>

            {/* Quick Tools Card */}
            <section className="rounded-2xl border border-slate-800/90 bg-[#0d121f]/90 p-5">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                เครื่องมือสำหรับผู้เล่น Windows
              </h4>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <a
                  href={JOYKEYHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-800"
                >
                  <Download className="h-4 w-4 text-cyan-400" />
                  ดาวน์โหลด JoyKeyHub.exe
                </a>
                <button
                  onClick={() => setKeybindOpen(true)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/40 hover:bg-slate-800"
                >
                  <Keyboard className="h-4 w-4 text-violet-400" />
                  ดู Keybind Guide
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: Join Form & Queue List */}
          <div className="space-y-6 lg:col-span-7">
            <section className="rounded-2xl border border-slate-800/90 bg-[#0d121f]/90 p-5 shadow-xl sm:p-6">
              <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-white">
                <UserPlus className="h-5 w-5 text-violet-400" />
                ลงชื่อเข้าคิว / ใส่รหัสจองคิว
              </h3>

              <form onSubmit={handleJoinQueue} className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-xs text-slate-400">
                    ชื่อผู้เล่น / Nickname *
                  </label>
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="เช่น ArtGamer"
                    maxLength={32}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-500"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs text-slate-400">
                    รหัสจองคิว (เว้นว่างเพื่อสุ่ม)
                  </label>
                  <input
                    type="text"
                    value={bookingCode}
                    onChange={(e) => setBookingCode(e.target.value)}
                    placeholder="เช่น JK-1024"
                    maxLength={16}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm uppercase text-white placeholder-slate-500 outline-none transition focus:border-cyan-500"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs text-slate-400">
                    ระยะเวลาเล่น
                  </label>
                  <select
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none transition focus:border-cyan-500"
                  >
                    <option value={30}>30 นาที</option>
                    <option value={60}>60 นาที</option>
                    <option value={90}>90 นาที</option>
                    <option value={120}>120 นาที</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 sm:col-span-12">
                  <p className="text-xs text-slate-400">
                    {formNotice ? (
                      <span className="text-cyan-300">{formNotice}</span>
                    ) : (
                      "ข้อมูลคิวถูกจัดเก็บผ่าน Repository Layer (พร้อมอัปเกรดต่อ Firebase Firestore ได้ทันที)"
                    )}
                  </p>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-500/15 transition hover:from-cyan-400 hover:to-violet-500"
                  >
                    <UserPlus className="h-4 w-4" />
                    ยืนยันเข้าคิว
                  </button>
                </div>
              </form>
            </section>

            {/* Queue List */}
            <section className="rounded-2xl border border-slate-800/90 bg-[#0d121f]/90 p-5 shadow-xl sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <Users className="h-5 w-5 text-emerald-400" />
                  รายการคิวทั้งหมด ({queueState.entries.length})
                </h3>
                <span className="text-xs text-slate-400">
                  รอคิวอยู่ {waitingEntries.length} คน
                </span>
              </div>

              {queueState.entries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-sm text-slate-400">
                  คิวว่างอยู่! สามารถลงชื่อเข้าเล่นได้ทันที
                </div>
              ) : (
                <div className="space-y-2.5">
                  {queueState.entries.map((entry, idx) => {
                    const isMine = entry.id === myTicketId;
                    const isPlaying = entry.status === "playing";
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${
                          isPlaying
                            ? "border-emerald-500/40 bg-emerald-500/10"
                            : isMine
                              ? "border-cyan-500/40 bg-cyan-500/10"
                              : "border-slate-800 bg-slate-950/60"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${
                              isPlaying
                                ? "bg-emerald-500 text-slate-950"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white">
                                {entry.playerName}
                              </span>
                              {isMine && (
                                <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                                  คิวของคุณ
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400">
                              รหัส: <span className="font-mono">{entry.bookingCode}</span> •{" "}
                              {entry.durationMinutes} นาที
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              isPlaying
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {isPlaying ? "กำลังเล่น" : `รอคิวลำดับที่ ${idx}`}
                          </span>
                          <button
                            onClick={() => handleRemoveEntry(entry.id)}
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                            title="ยกเลิก / ลบออกจากคิว"
                            aria-label="ลบออกจากคิว"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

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
    </div>
  );
}
