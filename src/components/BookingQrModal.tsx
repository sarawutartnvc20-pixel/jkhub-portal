"use client";

import { useEffect, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { compressSlipFile, generatePromptPayQrSvg } from "@/lib/promptpay";
import {
  formatHourRange,
  formatThaiDate,
  type ShopSettings,
} from "@/lib/timetable-store";

interface BookingQrModalProps {
  open: boolean;
  dateStr: string;
  isToday: boolean;
  hours: number[];
  settings: ShopSettings;
  initialName: string;
  initialContact: string;
  onClose: () => void;
  onConfirm: (payload: {
    playerName: string;
    contact: string;
    slipDataUrl: string | null;
  }) => Promise<void>;
}

export function BookingQrModal({
  open,
  dateStr,
  isToday,
  hours,
  settings,
  initialName,
  initialContact,
  onClose,
  onConfirm,
}: BookingQrModalProps) {
  const [playerName, setPlayerName] = useState(initialName);
  const [contact, setContact] = useState(initialContact);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [slipDataUrl, setSlipDataUrl] = useState<string | null>(null);
  const [slipStatus, setSlipStatus] = useState<string>("ยังไม่ได้เลือกรูป");
  const [processingSlip, setProcessingSlip] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const sortedHours = [...hours].sort((a, b) => a - b);
  const totalAmount = Math.max(0, Number(settings.pricePerHour || 0)) * sortedHours.length;
  const timeLabels = sortedHours.map(formatHourRange).join(", ");

  useEffect(() => {
    if (!open) return;
    setPlayerName(initialName);
    setContact(initialContact);
    setSlipDataUrl(null);
    setSlipStatus("ยังไม่ได้เลือกรูป");
    setError("");
    setSubmitting(false);

    if (totalAmount > 0 && settings.promptPayId) {
      let active = true;
      void generatePromptPayQrSvg(settings.promptPayId, totalAmount).then((svg) => {
        if (active) setQrSvg(svg);
      });
      return () => {
        active = false;
      };
    } else {
      setQrSvg(null);
    }
  }, [open, initialName, initialContact, totalAmount, settings.promptPayId]);

  if (!open || sortedHours.length === 0) return null;

  async function handleSlipChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingSlip(true);
    setSlipStatus("กำลังประมวลผลรูปสลิป...");
    setError("");
    const compressed = await compressSlipFile(file);
    setProcessingSlip(false);
    if (!compressed) {
      setSlipDataUrl(null);
      setSlipStatus("อ่านไฟล์รูปไม่สำเร็จ");
      setError("ไม่สามารถอ่านไฟล์รูปนี้ได้ กรุณาลองเลือกรูปสลิปใหม่อีกครั้ง");
      return;
    }
    setSlipDataUrl(compressed);
    setSlipStatus(file.name ? file.name.slice(0, 28) : "แนบสลิปแล้ว");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const cleanName = playerName.trim();
    const cleanContact = contact.trim();
    if (!cleanName) {
      setError("กรุณากรอกชื่อเล่นของคุณ");
      return;
    }
    if (!cleanContact) {
      setError("กรุณากรอกช่องทางติดต่อ (เบอร์โทร / Line / ชื่อเฟซ)");
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm({
        playerName: cleanName,
        contact: cleanContact,
        slipDataUrl,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "บันทึกการจองไม่สำเร็จ กรุณาลองใหม่"
      );
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#0c1222] p-5 shadow-2xl">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-white">
            ยืนยันการจองคิว & ชำระเงิน
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Booking summary card */}
        <div className="mb-4 space-y-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">วันที่:</span>
            <span className="font-semibold text-white">
              {isToday ? "วันนี้" : "พรุ่งนี้"} ({formatThaiDate(dateStr)})
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">
              ช่วงเวลา ({sortedHours.length} ชม.):
            </span>
            <span className="text-right font-bold tabular-nums text-emerald-400">
              {timeLabels}
            </span>
          </div>
          <div className="flex justify-between gap-2 border-t border-white/10 pt-1.5">
            <span className="text-slate-400">ยอดชำระ:</span>
            <span className="text-base font-extrabold tabular-nums text-amber-400">
              ฿{totalAmount}{" "}
              <span className="text-xs font-normal text-slate-400">
                {totalAmount <= 0 || settings.autoApprove
                  ? "(อนุมัติอัตโนมัติ)"
                  : "(แนบสลิปเพื่อให้แอดมินอนุมัติ)"}
              </span>
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Customer Quick Fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                ชื่อเล่นผู้จอง *
              </label>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                maxLength={32}
                required
                placeholder="เช่น บอล, อาร์ต, อุ้ม"
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                ช่องทางติดต่อ (เบอร์ / Line / เฟซ) *
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                maxLength={60}
                required
                placeholder="เช่น 081-234-5678"
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/60"
              />
            </div>
          </div>

          {/* Thai PromptPay QR Card */}
          {totalAmount > 0 ? (
            qrSvg ? (
              <div className="rounded-2xl bg-white p-4 text-center text-slate-900 shadow-lg">
                <div className="mx-auto mb-2.5 inline-block rounded-full bg-[#113566] px-3.5 py-1 text-[11px] font-extrabold tracking-wide text-white">
                  THAI QR PAYMENT · พร้อมเพย์
                </div>
                <div
                  className="mx-auto w-48 max-w-full [&>svg]:h-auto [&>svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
                <div className="mt-2 text-2xl font-black tabular-nums text-[#113566]">
                  ฿{totalAmount.toFixed(2)}
                </div>
                <div className="text-xs font-semibold text-slate-700">
                  {settings.promptPayName || "JKHub"} ({settings.promptPayId})
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  สแกนได้ทุกแอปธนาคาร ยอดเงินขึ้นอัตโนมัติ
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center text-xs text-amber-200">
                ยังไม่ได้ตั้งค่าเลขพร้อมเพย์ กรุณาติดต่อแอดมิน
              </div>
            )
          ) : (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-center text-sm font-semibold text-emerald-300">
              เปิดให้ทดลองเล่นฟรี ฿0 • กดยืนยันแล้วจองคิวได้ทันที
            </div>
          )}

          {/* Slip Upload from Phone Photo Library */}
          {totalAmount > 0 && (
            <div
              className={`rounded-xl border p-3.5 transition ${
                slipDataUrl
                  ? "border-emerald-500/40 bg-emerald-500/[0.06]"
                  : "border-white/15 bg-white/[0.03]"
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-sky-200">
                  แนบรูปสลิปการโอนเงิน{" "}
                  {settings.autoApprove ? "(ไม่บังคับ)" : "(แนะนำ)"}
                </span>
                <span
                  className={`text-[11px] ${
                    slipDataUrl ? "font-semibold text-emerald-300" : "text-slate-400"
                  }`}
                >
                  {slipStatus}
                </span>
              </div>

              <input
                id="portal-slip-upload"
                type="file"
                accept="image/*"
                onChange={handleSlipChange}
                className="hidden"
              />

              {!slipDataUrl ? (
                <label
                  htmlFor="portal-slip-upload"
                  className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-400/40 bg-sky-500/[0.06] px-4 py-4 text-center transition hover:border-sky-400/70 hover:bg-sky-500/10"
                >
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-3.5 py-1.5 text-xs font-bold text-sky-200">
                    {processingSlip ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    {processingSlip
                      ? "กำลังประมวลผลรูป..."
                      : "เลือกรูปสลิปจากคลังรูปภาพ"}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    แตะเพื่อเปิดคลังรูปในเครื่อง (รองรับสลิปทุกธนาคาร PNG / JPG / HEIC)
                  </span>
                </label>
              ) : (
                <div className="flex flex-col items-center gap-2.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    แนบรูปสลิปเรียบร้อย
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={slipDataUrl}
                    alt="ตัวอย่างสลิปโอนเงิน"
                    className="max-h-52 rounded-xl border border-white/15 object-contain"
                  />
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="portal-slip-upload"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                    >
                      <RefreshCw className="h-3 w-3" />
                      เปลี่ยนรูปสลิป
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setSlipDataUrl(null);
                        setSlipStatus("ยังไม่ได้เลือกรูป");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      ลบรูป
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || processingSlip}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                กำลังบันทึกการจอง...
              </>
            ) : totalAmount > 0 ? (
              "✅ โอนเงินแล้ว — ยืนยันการจองคิว"
            ) : (
              "✅ ยืนยันจองคิวเลย"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
