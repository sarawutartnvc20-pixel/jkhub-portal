"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  Check,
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
  QrCode,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { SnowBackground } from "@/components/SnowBackground";
import { KeybindGuideModal } from "@/components/KeybindGuideModal";
import { BookingQrModal } from "@/components/BookingQrModal";
import {
  WEBHOOK_METHOD_STORAGE_KEY,
  WEBHOOK_URL_STORAGE_KEY,
  WebhookSettingsModal,
} from "@/components/WebhookSettingsModal";
import { useHostStatus } from "@/hooks/useHostStatus";
import {
  DEFAULT_SHOP_SETTINGS,
  approveBookingById,
  bookHours,
  clearSlotByHour,
  createDefaultTimetableState,
  createTimetableRepository,
  findNextFreeSlot,
  formatHourRange,
  formatThaiDate,
  getBangkokParts,
  getDateStrOffset,
  getDayStats,
  getOrCreateTicketId,
  getPendingGroups,
  getSavedProfile,
  getSlot,
  mergeHostBookingsIntoView,
  pad2,
  rejectBookingById,
  saveProfile,
  type BookingSlot,
  type ShopSettings,
  type TimetableState,
} from "@/lib/timetable-store";

const STREAM_URL = (() => {
  const raw = (process.env.NEXT_PUBLIC_STREAM_URL || "").trim();
  if (
    raw &&
    /^https:\/\/[a-z0-9.-]+/i.test(raw) &&
    !/localhost|127\.0\.0\.1/i.test(raw)
  ) {
    return raw.endsWith("/") ? raw : `${raw}/`;
  }
  return "https://play-jkhub.duckdns.org/";
})();

const JOYKEYHUB_URL =
  (process.env.NEXT_PUBLIC_JOYKEYHUB_URL || "").trim() ||
  `${STREAM_URL}api/jkhub/download/JoyKeyHub.exe`;

const DEFAULT_WAKE_WEBHOOK =
  (process.env.NEXT_PUBLIC_WAKE_WEBHOOK_URL || "").trim();

const ADMIN_PIN = (process.env.NEXT_PUBLIC_ADMIN_PIN || "jkhubadmin").trim();
const ADMIN_SESSION_KEY = "jkhub_portal_admin_v1";

export default function LobbyPage() {
  const repo = useMemo(() => createTimetableRepository(), []);
  const {
    status: hostStatus,
    latencyMs,
    lastChecked,
    isWaking,
    wakeSecondsElapsed,
    wakeProgress,
    hostBookings,
    hostSettings,
    triggerWakeState,
    recheckNow,
  } = useHostStatus(STREAM_URL);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [timetable, setTimetable] = useState<TimetableState>(() =>
    createDefaultTimetableState()
  );
  const [loaded, setLoaded] = useState(false);
  const [ticketId, setTicketId] = useState<string>("");
  const [savedName, setSavedName] = useState<string>("");
  const [savedContact, setSavedContact] = useState<string>("");

  const bkk = useMemo(() => getBangkokParts(nowMs), [nowMs]);
  const todayStr = bkk.dateStr;
  const tomorrowStr = useMemo(() => getDateStrOffset(1, nowMs), [nowMs]);

  const [selectedDate, setSelectedDate] = useState<string>("");
  const activeDate =
    selectedDate === todayStr || selectedDate === tomorrowStr
      ? selectedDate
      : todayStr;

  const [selectedHours, setSelectedHours] = useState<number[]>([]);

  // Booking QR Modal
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrModalDate, setQrModalDate] = useState<string>("");
  const [qrModalHours, setQrModalHours] = useState<number[]>([]);

  // Utility Modals
  const [keybindOpen, setKeybindOpen] = useState(false);
  const [webhookOpen, setWebhookOpen] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(DEFAULT_WAKE_WEBHOOK);
  const [webhookMethod, setWebhookMethod] = useState<"POST" | "GET">("POST");
  const [wakeSending, setWakeSending] = useState(false);

  // Admin Owner Mode (for approving slips 24/7 even when home PC is off)
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);
  const [adminPinInput, setAdminPinInput] = useState("");
  const [adminPinErr, setAdminPinErr] = useState("");
  const [previewSlipUrl, setPreviewSlipUrl] = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showToast(msg: string, durationMs = 4000) {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), durationMs);
  }

  // Hydrate identity, webhook & admin unlock
  useEffect(() => {
    setTicketId(getOrCreateTicketId());
    const prof = getSavedProfile();
    setSavedName(prof.playerName);
    setSavedContact(prof.contact);
    try {
      const savedUrl = window.localStorage.getItem(WEBHOOK_URL_STORAGE_KEY);
      const savedMethod = window.localStorage.getItem(
        WEBHOOK_METHOD_STORAGE_KEY
      );
      if (savedUrl) setWebhookUrl(savedUrl);
      if (savedMethod === "GET" || savedMethod === "POST") {
        setWebhookMethod(savedMethod);
      }
      if (window.sessionStorage.getItem(ADMIN_SESSION_KEY) === "1") {
        setIsAdmin(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Load & subscribe to Timetable repository (Firestore or LocalStorage)
  useEffect(() => {
    let active = true;
    void repo.load().then((data) => {
      if (!active) return;
      setTimetable(data);
      setLoaded(true);
    });

    const unsub = repo.subscribe((incoming) => {
      if (!active) return;
      setTimetable(incoming);
      setLoaded(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [repo]);

  // 1-second Bangkok live clock
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Effective shop settings (sync live price/PromptPay from home host when available)
  const effectiveSettings: ShopSettings = useMemo(() => {
    return {
      ...DEFAULT_SHOP_SETTINGS,
      ...timetable.settings,
      ...(hostSettings?.promptPayId
        ? {
            promptPayId: hostSettings.promptPayId,
            promptPayName:
              hostSettings.promptPayName || timetable.settings.promptPayName,
          }
        : {}),
      ...(typeof hostSettings?.pricePerHour === "number"
        ? { pricePerHour: hostSettings.pricePerHour }
        : {}),
    };
  }, [timetable.settings, hostSettings]);

  // Combined bookings: Portal (Firestore/Local) + live Host PC slots (when online)
  const mergedBookings = useMemo(
    () => mergeHostBookingsIntoView(timetable.bookings, hostBookings),
    [timetable.bookings, hostBookings]
  );

  const dayStats = useMemo(
    () => getDayStats(mergedBookings, activeDate, nowMs),
    [mergedBookings, activeDate, nowMs]
  );

  const nextFree = useMemo(
    () => findNextFreeSlot(mergedBookings, nowMs),
    [mergedBookings, nowMs]
  );

  const currentHourSlot = useMemo(
    () => getSlot(mergedBookings, todayStr, bkk.hour),
    [mergedBookings, todayStr, bkk.hour]
  );

  // Locate customer's own slots (today & tomorrow)
  const mySlots = useMemo(() => {
    if (!ticketId) return [] as BookingSlot[];
    const list: BookingSlot[] = [];
    for (const dateKey of [todayStr, tomorrowStr]) {
      const dayMap = mergedBookings[dateKey] || {};
      for (let h = 0; h < 24; h++) {
        const s = dayMap[String(h)];
        if (!s || s.ticketId !== ticketId) continue;
        if (dateKey === todayStr && h < bkk.hour) continue;
        list.push(s);
      }
    }
    return list;
  }, [mergedBookings, ticketId, todayStr, tomorrowStr, bkk.hour]);

  const myCurrentConfirmed = useMemo(
    () =>
      mySlots.find(
        (s) =>
          s.date === todayStr &&
          s.hour === bkk.hour &&
          (s.status === "CONFIRMED" || s.status === "PLAYING")
      ) || null,
    [mySlots, todayStr, bkk.hour]
  );

  const myPendingSlot = useMemo(
    () => mySlots.find((s) => s.status === "PENDING") || null,
    [mySlots]
  );

  const myNextConfirmed = useMemo(
    () =>
      mySlots.find((s) => s.status === "CONFIRMED" || s.status === "PLAYING") ||
      null,
    [mySlots]
  );

  const canLaunchGame = hostStatus === "online" && Boolean(myCurrentConfirmed);

  const pendingGroupsForAdmin = useMemo(
    () => getPendingGroups(timetable.bookings),
    [timetable.bookings]
  );

  function openQrFor(dateStr: string, hours: number[]) {
    if (hours.length === 0) return;
    setQrModalDate(dateStr);
    setQrModalHours([...hours].sort((a, b) => a - b));
    setQrModalOpen(true);
  }

  function handleSlotClick(hour: number, slot: BookingSlot | null, isPast: boolean) {
    if (isPast) return;

    if (slot) {
      const isMine = Boolean(ticketId && slot.ticketId === ticketId);
      if (isMine && (slot.status === "CONFIRMED" || slot.status === "PLAYING")) {
        if (activeDate === todayStr && hour === bkk.hour) {
          if (hostStatus === "online") {
            window.location.href = STREAM_URL;
          } else {
            showToast(
              "ถึงคิวของคุณแล้ว แต่เครื่องโฮสต์กำลังพัก — กดปุ่มปลุกเครื่องด้านบนก่อนครับ",
              4500
            );
          }
        } else {
          showToast(
            `คิวของคุณคือ ${formatThaiDate(slot.date)} เวลา ${formatHourRange(hour)} — ปุ่มเข้าเล่นจะปลดล็อกเมื่อถึงเวลา`,
            4000
          );
        }
        return;
      }

      if (isMine && slot.status === "PENDING") {
        showToast("รายการนี้อยู่ระหว่างรอแอดมินตรวจสอบสลิปครับ", 3500);
        return;
      }

      if (isAdmin && slot.source !== "host") {
        if (
          window.confirm(
            `แอดมิน: ต้องการเคลียร์ชั่วโมง ${formatHourRange(hour)} ของ "${slot.playerName}" ให้ว่างใช่ไหม?`
          )
        ) {
          const next = clearSlotByHour(timetable, activeDate, hour);
          setTimetable(next);
          void repo.save(next);
          showToast(`เคลียร์ชั่วโมง ${pad2(hour)}:00 ให้ว่างแล้ว`);
        }
        return;
      }

      showToast(
        `ชั่วโมง ${formatHourRange(hour)} ถูกจองแล้ว กรุณาเลือกช่องสีเขียวที่ว่างอยู่ครับ`,
        3000
      );
      return;
    }

    // Toggle available green hour selection
    setSelectedHours((prev) => {
      if (prev.includes(hour)) {
        return prev.filter((h) => h !== hour);
      }
      if (prev.length >= 6) {
        showToast("เลือกได้สูงสุด 6 ชั่วโมงต่อครั้งครับ", 3000);
        return prev;
      }
      return [...prev, hour].sort((a, b) => a - b);
    });
  }

  async function handleConfirmBooking(payload: {
    playerName: string;
    contact: string;
    slipDataUrl: string | null;
  }) {
    const cleanName = payload.playerName.trim();
    const cleanContact = payload.contact.trim();
    saveProfile({ playerName: cleanName, contact: cleanContact });
    setSavedName(cleanName);
    setSavedContact(cleanContact);

    const latest = await repo.load();
    const effectiveLatest: TimetableState = {
      ...latest,
      settings: effectiveSettings,
    };

    const res = bookHours(effectiveLatest, {
      ticketId: ticketId || getOrCreateTicketId(),
      playerName: cleanName,
      contact: cleanContact,
      date: qrModalDate,
      hours: qrModalHours,
      slipDataUrl: payload.slipDataUrl,
    });

    if (!res.ok || !res.nextState) {
      throw new Error(res.error || "จองไม่สำเร็จ กรุณาลองใหม่");
    }

    await repo.save(res.nextState);
    setTimetable(res.nextState);
    setSelectedHours([]);
    setQrModalOpen(false);

    if (res.status === "CONFIRMED") {
      showToast(
        "ยืนยันการจองสำเร็จ! เมื่อถึงเวลาและเครื่อง Online กดเข้าเล่นเกมจริงได้ทันที",
        5000
      );
    } else {
      showToast(
        "ส่งสลิปจองคิวเรียบร้อย! รอแอดมินตรวจสอบและกดอนุมัติ (ตารางอัปเดตอัตโนมัติ)",
        5500
      );
    }
  }

  async function handleCancelMyBooking(bookingId: string) {
    if (!window.confirm("ต้องการยกเลิกการจองนี้ใช่หรือไม่?")) return;
    const latest = await repo.load();
    const next = rejectBookingById(latest, bookingId);
    await repo.save(next);
    setTimetable(next);
    showToast("ยกเลิกการจองเรียบร้อยแล้ว");
  }

  async function handleAdminApprove(bookingId: string) {
    const latest = await repo.load();
    const next = approveBookingById(latest, bookingId);
    await repo.save(next);
    setTimetable(next);
    showToast("อนุมัติคิวเรียบร้อยแล้ว!");
  }

  async function handleAdminReject(bookingId: string) {
    if (!window.confirm("ยืนยันปฏิเสธและปล่อยชั่วโมงนี้ให้ว่าง?")) return;
    const latest = await repo.load();
    const next = rejectBookingById(latest, bookingId);
    await repo.save(next);
    setTimetable(next);
    showToast("ปฏิเสธรายการและคืนชั่วโมงว่างแล้ว");
  }

  async function handleToggleAutoApprove() {
    const latest = await repo.load();
    const next: TimetableState = {
      ...latest,
      settings: {
        ...effectiveSettings,
        autoApprove: !effectiveSettings.autoApprove,
      },
      updatedAt: Date.now(),
    };
    await repo.save(next);
    setTimetable(next);
    showToast(
      next.settings.autoApprove
        ? "เปิดโหมดอนุมัติอัตโนมัติแล้ว (ลูกค้าจองแล้วเข้าเล่นได้ทันที)"
        : "เปลี่ยนเป็นโหมดตรวจสลิปก่อนอนุมัติแล้ว"
    );
  }

  async function handleWakeHost() {
    if (!webhookUrl) {
      setWebhookOpen(true);
      showToast("กรุณาตั้งค่า Webhook URL เพื่อส่งสัญญาณปลุกเครื่องโฮสต์", 4500);
      return;
    }

    setWakeSending(true);
    triggerWakeState();
    try {
      await fetch(webhookUrl, {
        method: webhookMethod,
        mode: "no-cors",
        headers:
          webhookMethod === "POST"
            ? { "Content-Type": "application/json" }
            : undefined,
        body:
          webhookMethod === "POST"
            ? JSON.stringify({
                event: "wake_host",
                source: "jkhub-portal-lobby",
                timestamp: new Date().toISOString(),
              })
            : undefined,
      });
      showToast(
        "ส่งสัญญาณแจ้งเตือน/ปลุกเครื่องโฮสต์แล้ว กำลังรอคอมออนไลน์ (30-60 วินาที)...",
        6000
      );
    } catch {
      showToast(
        "ส่งคำสั่งปลุกเครื่องแล้ว ระบบจะเช็กสถานะให้อัตโนมัติทุก 5 วินาที",
        5000
      );
    } finally {
      setWakeSending(false);
    }
  }

  function handleAdminLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (adminPinInput.trim() === ADMIN_PIN) {
      setIsAdmin(true);
      setAdminLoginOpen(false);
      setAdminPinInput("");
      setAdminPinErr("");
      try {
        window.sessionStorage.setItem(ADMIN_SESSION_KEY, "1");
      } catch {
        // ignore
      }
      showToast("เข้าสู่โหมดผู้ดูแลร้าน (Admin) แล้ว");
    } else {
      setAdminPinErr("รหัสผ่านแอดมินไม่ถูกต้อง");
    }
  }

  const price = Math.max(0, Number(effectiveSettings.pricePerHour || 0));
  const selectedTotal = selectedHours.length * price;

  return (
    <main className="relative min-h-dvh overflow-x-hidden bg-[#060913] pb-28 text-slate-100">
      <SnowBackground />

      {/* Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-36 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-indigo-600/15 blur-[130px]" />
        <div className="absolute right-[-120px] top-1/3 h-[340px] w-[340px] rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 w-[92%] max-w-md -translate-x-1/2 rounded-2xl border border-cyan-400/35 bg-slate-900/95 px-4 py-3 text-center text-sm font-medium text-cyan-100 shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}

      <div className="relative z-10 mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:py-7">
        {/* 1. Top Navigation Bar */}
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d1424]/85 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
              aria-label="กลับหน้าแรก"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-sm font-black text-white shadow-lg shadow-indigo-500/30">
              JK
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                  {effectiveSettings.shopName}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                    repo.mode === "firestore"
                      ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                      : "border-sky-400/30 bg-sky-500/10 text-sky-300"
                  }`}
                >
                  {repo.mode === "firestore" ? (
                    <>
                      <Cloud className="h-3 w-3" />
                      Firestore 24 ชม.
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3 w-3" />
                      Local Mode
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                ตารางจองคิว 24 ชม. • จองล่วงหน้าได้แม้คอมโฮสต์กำลังพัก
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-bold tabular-nums text-cyan-200">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              {pad2(bkk.hour)}:{pad2(bkk.minute)}:{pad2(bkk.second)} น.
            </div>
            <button
              type="button"
              onClick={() => setKeybindOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
            >
              <Keyboard className="h-3.5 w-3.5 text-cyan-300" />
              คู่มือปุ่มกด
            </button>
            <a
              href={JOYKEYHUB_URL}
              download="JoyKeyHub.exe"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
            >
              <Download className="h-3.5 w-3.5" />
              JoyKeyHub.exe
            </a>
            <button
              type="button"
              onClick={() => setWebhookOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
              title="ตั้งค่า Webhook ปลุกเครื่อง"
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* 2. Host Status Strip + Smart Hero Action / Launch Game Gate */}
        <section
          className={`mb-5 rounded-2xl border p-4 transition-colors sm:p-5 ${
            myCurrentConfirmed
              ? "border-emerald-400/40 bg-gradient-to-br from-emerald-500/15 via-[#0d1629] to-indigo-500/10"
              : hostStatus === "standby"
              ? "border-amber-400/35 bg-gradient-to-br from-amber-500/10 via-[#0d1424] to-[#0a0f1c]"
              : "border-white/12 bg-gradient-to-br from-indigo-500/10 via-[#0d1424] to-[#0a0f1c]"
          }`}
        >
          {/* Top Host Status Bar */}
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              {hostStatus === "online" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                  <Wifi className="h-3.5 w-3.5" />
                  เครื่องพร้อมเล่น (Online)
                  {latencyMs !== null && (
                    <span className="ml-1 font-mono text-[11px] text-emerald-200/90">
                      {latencyMs} ms
                    </span>
                  )}
                </span>
              ) : hostStatus === "standby" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300">
                  <WifiOff className="h-3.5 w-3.5" />
                  เครื่องกำลังพัก (Standby) — จองคิวไว้ล่วงหน้าได้
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-400/30 bg-slate-500/15 px-3 py-1 text-xs font-bold text-slate-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  กำลังตรวจสอบเครื่องโฮสต์...
                </span>
              )}

              {hostBookings && hostStatus === "online" && (
                <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300">
                  ซิงค์ตารางสดจากเครื่องโฮสต์แล้ว
                </span>
              )}
              {lastChecked && (
                <span className="hidden text-[11px] tabular-nums text-slate-500 sm:inline">
                  อัปเดตทุก 5 วินาที
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {hostStatus === "standby" && (
                <button
                  type="button"
                  onClick={handleWakeHost}
                  disabled={wakeSending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-60"
                >
                  {wakeSending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Power className="h-3.5 w-3.5" />
                  )}
                  {isWaking ? "กำลังปลุกเครื่อง..." : "แจ้งเตือน / ปลุกเครื่อง"}
                </button>
              )}
              <button
                type="button"
                onClick={() => void recheckNow()}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10"
              >
                <RefreshCw className="h-3 w-3" />
                เช็กใหม่
              </button>
            </div>
          </div>

          {isWaking && hostStatus === "standby" && (
            <div className="mb-3.5 rounded-xl border border-amber-400/25 bg-black/30 p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-amber-200">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <BellRing className="h-3.5 w-3.5 animate-pulse" />
                  กำลังรอเครื่องโฮสต์ออนไลน์อัตโนมัติ ({wakeSecondsElapsed} วิ)
                </span>
                <span className="font-mono">{wakeProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-700"
                  style={{ width: `${wakeProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Hero CTA Row */}
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="min-w-0">
              {myCurrentConfirmed ? (
                <>
                  <div className="mb-1 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    ถึงรอบเวลาเล่นของคุณแล้ว ({formatHourRange(myCurrentConfirmed.hour)})
                  </div>
                  <h2 className="text-xl font-black text-white sm:text-2xl">
                    {canLaunchGame
                      ? "พร้อมเข้าเล่นเกมจริงทันที!"
                      : "ถึงคิวแล้ว — รอเครื่องโฮสต์ออนไลน์"}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                    {canLaunchGame
                      ? "เครื่องโฮสต์ออนไลน์พร้อมสตรีม กดปุ่มสีเขียวเพื่อเข้าสู่ห้องเล่นเกมได้เลย"
                      : "กดปุ่ม 'แจ้งเตือน / ปลุกเครื่อง' ด้านบน ปุ่มเข้าเล่นจะปลดล็อกให้อัตโนมัติทันทีที่คอมเปิด"}
                  </p>
                </>
              ) : myPendingSlot ? (
                <>
                  <div className="mb-1 inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    ⏳ รายการของคุณกำลังรอแอดมินตรวจสอบสลิป
                  </div>
                  <h2 className="text-lg font-extrabold text-white sm:text-xl">
                    จองไว้: {myPendingSlot.date === todayStr ? "วันนี้" : "พรุ่งนี้"}{" "}
                    <span className="tabular-nums text-amber-300">
                      {formatHourRange(myPendingSlot.hour)}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    เมื่อแอดมินกดอนุมัติ สถานะในตารางจะเปลี่ยนเป็นสีม่วง (คิวของคุณ) อัตโนมัติ
                  </p>
                </>
              ) : myNextConfirmed ? (
                <>
                  <div className="mb-1 inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                    ★ คิวของคุณได้รับการยืนยันแล้ว
                  </div>
                  <h2 className="text-lg font-extrabold text-white sm:text-xl">
                    รอบของคุณ:{" "}
                    {myNextConfirmed.date === todayStr ? "วันนี้" : "พรุ่งนี้"}{" "}
                    <span className="tabular-nums text-indigo-300">
                      {formatHourRange(myNextConfirmed.hour)}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    ปุ่ม &quot;เข้าเล่นเกมจริง (Launch Game)&quot; จะปลดล็อกให้อัตโนมัติเมื่อถึงชั่วโมงของคุณและเครื่องโฮสต์ออนไลน์
                  </p>
                </>
              ) : !currentHourSlot ? (
                <>
                  <div className="mb-1 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    ● Available • ชั่วโมงนี้ว่างอยู่ ({formatHourRange(bkk.hour)})
                  </div>
                  <h2 className="text-xl font-black text-white sm:text-2xl">
                    เลือกชั่วโมงสีเขียวด้านล่างเพื่อจองคิว & สแกน QR
                  </h2>
                  <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                    คลิกเลือกได้หลายชั่วโมงติดกัน • อัตราค่าบริการ{" "}
                    <strong className="tabular-nums text-emerald-300">
                      {price > 0 ? `฿${price}/ชม.` : "ฟรี"}
                    </strong>{" "}
                    • จองได้ตลอด 24 ชม.
                  </p>
                </>
              ) : (
                <>
                  <div className="mb-1 inline-flex items-center gap-1.5 text-xs font-bold text-rose-300">
                    ● Occupied • ชั่วโมงนี้มีผู้ใช้งานอยู่ ({formatHourRange(bkk.hour)})
                  </div>
                  <h2 className="text-xl font-black text-white sm:text-2xl">
                    {nextFree ? (
                      <>
                        ชั่วโมงว่างถัดไป:{" "}
                        {nextFree.date === todayStr ? "วันนี้" : "พรุ่งนี้"}{" "}
                        <span className="tabular-nums text-emerald-400">
                          {formatHourRange(nextFree.hour)}
                        </span>
                      </>
                    ) : (
                      "คิววันนี้และพรุ่งนี้เต็มทั้งหมด"
                    )}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    คลิกเลือกชั่วโมงสีเขียวในตารางด้านล่างเพื่อจองล่วงหน้าได้เลย
                  </p>
                </>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {canLaunchGame ? (
                <a
                  href={STREAM_URL}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/30 transition hover:brightness-110"
                >
                  <Gamepad2 className="h-4 w-4" />
                  เข้าเล่นเกมจริง (Launch Game)
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : myCurrentConfirmed ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-200"
                >
                  <Lock className="h-4 w-4" />
                  รอเครื่องโฮสต์ออนไลน์...
                </button>
              ) : myPendingSlot ? (
                <button
                  type="button"
                  onClick={() => void handleCancelMyBooking(myPendingSlot.bookingId)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  ยกเลิกการจองนี้
                </button>
              ) : !currentHourSlot ? (
                <button
                  type="button"
                  onClick={() => openQrFor(todayStr, [bkk.hour])}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110"
                >
                  <QrCode className="h-4 w-4" />
                  จองชั่วโมงนี้ ({pad2(bkk.hour)}:00)
                </button>
              ) : nextFree ? (
                <button
                  type="button"
                  onClick={() => openQrFor(nextFree.date, [nextFree.hour])}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
                >
                  <QrCode className="h-4 w-4" />
                  จองชั่วโมงว่างถัดไป ({pad2(nextFree.hour)}:00)
                </button>
              ) : null}

              {!canLaunchGame && !myCurrentConfirmed && (
                <button
                  type="button"
                  disabled
                  title="ปุ่มเข้าเล่นเกมจริงจะปลดล็อกเมื่อถึงคิวของคุณและเครื่องโฮสต์ออนไลน์"
                  className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-xs font-semibold text-slate-400"
                >
                  <Lock className="h-3.5 w-3.5" />
                  เข้าเล่นเกมจริง
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 3. Admin Panel (Visible only when Admin PIN unlocked) */}
        {isAdmin && (
          <section className="mb-5 rounded-2xl border border-amber-400/35 bg-[#121728]/95 p-4 shadow-xl sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-400" />
                <h2 className="text-sm font-extrabold text-amber-200 sm:text-base">
                  แผงควบคุมแอดมิน (Admin Dashboard)
                </h2>
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold tabular-nums text-amber-300">
                  รอตรวจสลิป {pendingGroupsForAdmin.length}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleAutoApprove()}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    effectiveSettings.autoApprove
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                      : "border-white/15 bg-white/5 text-slate-300"
                  }`}
                >
                  อนุมัติอัตโนมัติ:{" "}
                  {effectiveSettings.autoApprove ? "เปิด" : "ปิด (ตรวจสลิป)"}
                </button>
                <a
                  href={`${STREAM_URL}?admin=1`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-bold text-indigo-200 hover:bg-indigo-500/25"
                >
                  เปิด Admin เครื่องโฮสต์
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setIsAdmin(false);
                    try {
                      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
                    } catch {
                      // ignore
                    }
                    showToast("ออกจากโหมดแอดมินแล้ว");
                  }}
                  className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  ออกโหมดแอดมิน
                </button>
              </div>
            </div>

            {pendingGroupsForAdmin.length === 0 ? (
              <p className="text-xs text-slate-400">
                ยังไม่มีสลิปรอตรวจสอบ • คลิกที่ช่องเวลาสีแดง/เหลืองในตารางด้านล่างเพื่อเคลียร์คิวได้ทันที
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pendingGroupsForAdmin.map((p) => (
                  <div
                    key={p.bookingId}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-amber-400/30 bg-black/35 p-3.5"
                  >
                    <div>
                      <div className="font-bold text-white">{p.playerName}</div>
                      {p.contact && (
                        <div className="text-xs text-slate-400">
                          ติดต่อ: {p.contact}
                        </div>
                      )}
                      <div className="mt-1 text-xs font-semibold tabular-nums text-amber-300">
                        {formatThaiDate(p.date)} •{" "}
                        {p.hours.map(formatHourRange).join(", ")} • ฿{p.amount}
                      </div>
                    </div>

                    {p.slipDataUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewSlipUrl(p.slipDataUrl)}
                        className="overflow-hidden rounded-lg border border-white/15 bg-black/50"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.slipDataUrl}
                          alt="รูปสลิปลูกค้า"
                          className="h-36 w-full object-contain transition hover:scale-105"
                        />
                      </button>
                    ) : (
                      <div className="rounded-lg border border-white/10 bg-white/[0.03] py-3 text-center text-xs text-slate-400">
                        ลูกค้าไม่ได้แนบรูปสลิป
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleAdminApprove(p.bookingId)}
                        className="flex-1 rounded-xl bg-emerald-500 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
                      >
                        ✓ อนุมัติ
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAdminReject(p.bookingId)}
                        className="flex-1 rounded-xl border border-rose-500/40 bg-rose-500/20 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/30"
                      >
                        ✕ ปฏิเสธ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 4. 4 KPI Summary Cards (Matching Original Production UI) */}
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-3.5 sm:p-4">
            <div className="text-[11.5px] text-slate-400">
              ชั่วโมงว่าง ({activeDate === todayStr ? "วันนี้" : "พรุ่งนี้"})
            </div>
            <div className="mt-1 text-xl font-black tabular-nums text-emerald-400 sm:text-2xl">
              {dayStats.free} ชั่วโมง
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-3.5 sm:p-4">
            <div className="text-[11.5px] text-slate-400">
              ชั่วโมงที่ถูกจอง / กำลังเล่น
            </div>
            <div className="mt-1 text-xl font-black tabular-nums text-rose-400 sm:text-2xl">
              {dayStats.booked} ชั่วโมง
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-3.5 sm:p-4">
            <div className="text-[11.5px] text-slate-400">ชั่วโมงว่างถัดไป</div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-sky-300 sm:text-xl">
              {nextFree
                ? `${nextFree.date === todayStr ? "วันนี้" : "พรุ่งนี้"} ${pad2(
                    nextFree.hour
                  )}:00 น.`
                : "เต็มชั่วคราว"}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-3.5 sm:p-4">
            <div className="text-[11.5px] text-slate-400">อัตราค่าบริการ</div>
            <div className="mt-1 text-xl font-black tabular-nums text-white sm:text-2xl">
              {price > 0 ? `฿${price} / ชม.` : "เปิดทดลองฟรี"}
            </div>
          </div>
        </div>

        {/* 5. 24-Hour Time-Slot Grid (Main Timetable Board!) */}
        <section className="mb-6 rounded-2xl border border-white/12 bg-[#0d1424]/90 p-4 shadow-2xl backdrop-blur-md sm:p-6">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-black text-white sm:text-xl">
                ตารางเวลา 24 ชั่วโมง (24-Hour Schedule)
              </h2>
              <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
                คลิกเลือกชั่วโมงสีเขียวได้หลายชั่วโมงติดกัน แล้วกดปุ่มสแกน QR จ่ายเงินด้านล่าง
              </p>
            </div>

            {/* Today / Tomorrow Tabs */}
            <div className="inline-flex rounded-xl border border-white/10 bg-black/40 p-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayStr);
                  setSelectedHours([]);
                }}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                  activeDate === todayStr
                    ? "bg-indigo-500 text-white shadow-md"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                วันนี้ ({formatThaiDate(todayStr)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(tomorrowStr);
                  setSelectedHours([]);
                }}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                  activeDate === tomorrowStr
                    ? "bg-indigo-500 text-white shadow-md"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                พรุ่งนี้ ({formatThaiDate(tomorrowStr)})
              </button>
            </div>
          </div>

          {/* Semantic Color Legend */}
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/5 bg-black/25 px-3.5 py-2.5 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              ว่าง (Available)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" />
              คิวของคุณ (Your Slot)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              รอตรวจสลิป (Pending)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
              จองแล้ว / กำลังเล่น (Booked)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
              เลยเวลาแล้ว (Past)
            </span>
          </div>

          {/* 24-Hour Cards Grid */}
          {!loaded ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
              กำลังโหลดตารางเวลา 24 ชั่วโมง...
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 24 }, (_, hour) => {
                const slot = getSlot(mergedBookings, activeDate, hour);
                const isNow = activeDate === todayStr && hour === bkk.hour;
                const isPast = activeDate === todayStr && hour < bkk.hour;
                const isSelected = selectedHours.includes(hour);
                const isMine = Boolean(slot && ticketId && slot.ticketId === ticketId);

                let cardStyle =
                  "border-emerald-500/30 bg-emerald-500/[0.08] hover:border-emerald-400/70 hover:bg-emerald-500/[0.15] cursor-pointer";
                let statusColor = "text-emerald-300";
                let statusText = "● ว่าง";
                let subText = "กดเพื่อจองชั่วโมงนี้";

                if (isPast) {
                  cardStyle =
                    "border-white/5 bg-white/[0.02] opacity-45 cursor-not-allowed";
                  statusColor = "text-slate-500";
                  statusText = "เลยเวลาแล้ว";
                  subText = slot ? slot.playerName : "—";
                } else if (slot) {
                  if (
                    isMine &&
                    (slot.status === "CONFIRMED" || slot.status === "PLAYING")
                  ) {
                    cardStyle =
                      "border-indigo-400/60 bg-indigo-500/20 hover:bg-indigo-500/30 cursor-pointer shadow-md shadow-indigo-500/15";
                    statusColor = "text-indigo-200";
                    statusText = isNow ? "▶ เข้าเล่นได้เลย!" : "★ คิวของคุณแล้ว";
                    subText = isNow
                      ? "คลิกเพื่อเข้าเล่นเกม"
                      : `จองแล้ว · ${slot.playerName}`;
                  } else if (slot.status === "PENDING") {
                    cardStyle =
                      "border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/20 cursor-pointer";
                    statusColor = "text-amber-300";
                    statusText = isMine
                      ? "⏳ รอตรวจสลิป (คุณ)"
                      : "⏳ รอตรวจสลิป";
                    subText = slot.playerName;
                  } else {
                    cardStyle = isAdmin
                      ? "border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/20 cursor-pointer"
                      : "border-rose-500/30 bg-rose-500/10 cursor-default";
                    statusColor = "text-rose-300";
                    statusText =
                      slot.status === "PLAYING"
                        ? "● กำลังเล่นอยู่"
                        : "🔒 จองแล้ว";
                    subText =
                      isAdmin && slot.source !== "host"
                        ? `${slot.playerName} (คลิกเคลียร์)`
                        : `ผู้เล่น · ${slot.playerName}`;
                  }
                } else if (isSelected) {
                  cardStyle =
                    "border-cyan-400 bg-cyan-500/25 ring-2 ring-cyan-400/50 cursor-pointer shadow-lg shadow-cyan-500/20";
                  statusColor = "text-cyan-200";
                  statusText = "✓ เลือกชั่วโมงนี้แล้ว";
                  subText = "กดซ้ำเพื่อยกเลิก";
                }

                return (
                  <button
                    key={hour}
                    type="button"
                    disabled={isPast}
                    onClick={() => handleSlotClick(hour, slot, isPast)}
                    className={`group relative flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${cardStyle} ${
                      isNow ? "ring-1 ring-white/40" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold tabular-nums text-white sm:text-[13px]">
                        {pad2(hour)}:00–{pad2((hour + 1) % 24)}:00
                      </span>
                      {isNow ? (
                        <span className="rounded-md bg-cyan-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                          ตอนนี้
                        </span>
                      ) : !isPast && !slot ? (
                        <span className="rounded-md bg-black/35 px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-emerald-300">
                          {isSelected ? (
                            <Check className="h-3 w-3" />
                          ) : price > 0 ? (
                            `฿${price}`
                          ) : (
                            "ฟรี"
                          )}
                        </span>
                      ) : null}
                    </div>

                    <div className={`mt-2.5 text-xs font-bold ${statusColor}`}>
                      {statusText}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-400">
                      {subText}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 6. JoyKeyHub PC Helper Card */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-indigo-400/25 bg-gradient-to-r from-indigo-500/12 via-[#0d1424] to-cyan-500/10 p-4 sm:flex-row sm:items-center sm:p-5">
          <div>
            <div className="text-[11px] font-bold tracking-wide text-cyan-300">
              ✦ โปรแกรมเฉพาะของทางร้าน · PC คีย์บอร์ด + เมาส์ & ซับไทย
            </div>
            <h3 className="mt-0.5 text-base font-extrabold text-white">
              เล่นบนคอมพิวเตอร์ไม่มีจอย? ดาวน์โหลด JoyKeyHub.exe ฟรี
            </h3>
            <p className="mt-0.5 text-xs text-slate-300">
              แปลงคีย์บอร์ดและเมาส์เป็นจอยคอนโทรลเลอร์อัตโนมัติ รองรับปุ่มลัดและคู่มือครบชุด
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setKeybindOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-white/10"
            >
              <Keyboard className="h-3.5 w-3.5 text-cyan-300" />
              ดูคู่มือปุ่มกด
            </button>
            <a
              href={JOYKEYHUB_URL}
              download="JoyKeyHub.exe"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" />
              ดาวน์โหลด JoyKeyHub.exe
            </a>
          </div>
        </section>

        {/* Footer with subtle Admin link */}
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-500">
          <span>
            {effectiveSettings.shopName} • ตารางจองคิว 24 ชม. (Vercel Cloud)
          </span>
          {!isAdmin && (
            <button
              type="button"
              onClick={() => {
                setAdminPinInput("");
                setAdminPinErr("");
                setAdminLoginOpen(true);
              }}
              className="text-slate-400 underline decoration-slate-600 underline-offset-4 transition hover:text-white"
            >
              สำหรับผู้ดูแลร้าน (Admin)
            </button>
          )}
        </footer>
      </div>

      {/* Floating Sticky Checkout Bar when user selects 1+ green hours */}
      {selectedHours.length > 0 && (
        <div className="fixed bottom-4 left-1/2 z-40 flex w-[94%] max-w-2xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/40 bg-[#0d1629]/95 px-4 py-3.5 shadow-2xl shadow-black/70 backdrop-blur-md">
          <div>
            <div className="text-sm font-extrabold tabular-nums text-white">
              เลือกแล้ว {selectedHours.length} ชั่วโมง (
              {selectedHours.map((h) => `${pad2(h)}:00`).join(", ")})
            </div>
            <div className="text-xs font-bold tabular-nums text-emerald-400">
              ยอดรวม ฿{selectedTotal} •{" "}
              {activeDate === todayStr ? "วันนี้" : "พรุ่งนี้"} (
              {formatThaiDate(activeDate)})
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedHours([])}
              className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-300 transition hover:bg-white/10"
            >
              ล้าง
            </button>
            <button
              type="button"
              onClick={() => openQrFor(activeDate, selectedHours)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 sm:text-sm"
            >
              <CheckCircle2 className="h-4 w-4" />
              สแกน QR จ่ายเงิน →
            </button>
          </div>
        </div>
      )}

      {/* Booking + Thai PromptPay QR + Slip Upload Modal */}
      <BookingQrModal
        open={qrModalOpen}
        dateStr={qrModalDate || activeDate}
        isToday={(qrModalDate || activeDate) === todayStr}
        hours={qrModalHours}
        settings={effectiveSettings}
        initialName={savedName}
        initialContact={savedContact}
        onClose={() => setQrModalOpen(false)}
        onConfirm={handleConfirmBooking}
      />

      {/* Admin PIN Unlock Modal */}
      {adminLoginOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdminLoginOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0d1424] p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">
                เข้าสู่โหมดผู้ดูแลร้าน (Admin)
              </h3>
              <button
                type="button"
                onClick={() => setAdminLoginOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-400">
              ใช้สำหรับตรวจสลิป กดอนุมัติคิว หรือเคลียร์ชั่วโมงว่างบนหน้าเว็บ
            </p>
            <form onSubmit={handleAdminLoginSubmit} className="space-y-3">
              <input
                type="password"
                value={adminPinInput}
                onChange={(e) => setAdminPinInput(e.target.value)}
                placeholder="กรอกรหัสผ่านแอดมิน"
                autoFocus
                required
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400/60"
              />
              {adminPinErr && (
                <div className="text-xs font-semibold text-rose-300">
                  {adminPinErr}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-amber-300"
              >
                ปลดล็อกโหมดแอดมิน
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Full Slip Preview Lightbox for Admin */}
      {previewSlipUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setPreviewSlipUrl(null)}
        >
          <div className="relative max-h-[90dvh] max-w-lg">
            <button
              type="button"
              onClick={() => setPreviewSlipUrl(null)}
              className="absolute -right-2 -top-2 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg"
            >
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewSlipUrl}
              alt="รูปสลิปขนาดเต็ม"
              className="max-h-[85dvh] rounded-2xl border border-white/20 object-contain"
            />
          </div>
        </div>
      )}

      {/* Keybind Guide & Wake Webhook Modals */}
      <KeybindGuideModal
        open={keybindOpen}
        onClose={() => setKeybindOpen(false)}
      />
      <WebhookSettingsModal
        open={webhookOpen}
        onClose={() => setWebhookOpen(false)}
        webhookUrl={webhookUrl}
        webhookMethod={webhookMethod}
        onSave={(url, method) => {
          setWebhookUrl(url);
          setWebhookMethod(method);
          try {
            if (url) {
              window.localStorage.setItem(WEBHOOK_URL_STORAGE_KEY, url);
            } else {
              window.localStorage.removeItem(WEBHOOK_URL_STORAGE_KEY);
            }
            window.localStorage.setItem(WEBHOOK_METHOD_STORAGE_KEY, method);
          } catch {
            // ignore
          }
          showToast(
            url ? "บันทึกการตั้งค่า Webhook ปลุกเครื่องแล้ว" : "ล้างค่า Webhook แล้ว"
          );
        }}
      />
    </main>
  );
}
