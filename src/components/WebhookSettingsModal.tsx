"use client";

import { useState, useEffect } from "react";
import { Webhook, X, CheckCircle2, AlertCircle, Send } from "lucide-react";

export const WEBHOOK_URL_STORAGE_KEY = "jkhub_wake_webhook_url_v1";
export const WEBHOOK_METHOD_STORAGE_KEY = "jkhub_wake_webhook_method_v1";

interface WebhookSettingsModalProps {
  open: boolean;
  onClose: () => void;
  webhookUrl: string;
  webhookMethod: "POST" | "GET";
  onSave: (url: string, method: "POST" | "GET") => void;
}

export function WebhookSettingsModal({
  open,
  onClose,
  webhookUrl,
  webhookMethod,
  onSave,
}: WebhookSettingsModalProps) {
  const [urlInput, setUrlInput] = useState(webhookUrl);
  const [methodInput, setMethodInput] = useState<"POST" | "GET">(webhookMethod);
  const [testStatus, setTestStatus] = useState<
    "idle" | "testing" | "success" | "error"
  >("idle");
  const [testMessage, setTestMessage] = useState("");

  useEffect(() => {
    if (open) {
      setUrlInput(webhookUrl);
      setMethodInput(webhookMethod);
      setTestStatus("idle");
      setTestMessage("");
    }
  }, [open, webhookUrl, webhookMethod]);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(urlInput.trim(), methodInput);
    onClose();
  };

  const handleTest = async () => {
    const target = urlInput.trim();
    if (!target) {
      setTestStatus("error");
      setTestMessage("กรุณากรอก Webhook URL ก่อนทดสอบ");
      return;
    }

    setTestStatus("testing");
    setTestMessage("");
    try {
      const res = await fetch(target, {
        method: methodInput,
        headers:
          methodInput === "POST"
            ? { "Content-Type": "application/json" }
            : undefined,
        body:
          methodInput === "POST"
            ? JSON.stringify({
                event: "jkhub_wake_test",
                content: "🔔 ทดสอบการเชื่อมต่อ Webhook จาก JKHub Portal",
                timestamp: new Date().toISOString(),
              })
            : undefined,
      });
      if (res.ok || res.status === 204) {
        setTestStatus("success");
        setTestMessage(`ส่งสำเร็จ (HTTP ${res.status})`);
      } else {
        setTestStatus("error");
        setTestMessage(`ปลายทางตอบกลับ HTTP ${res.status}`);
      }
    } catch (err) {
      setTestStatus("error");
      setTestMessage(
        err instanceof Error
          ? `ไม่สามารถเชื่อมต่อได้: ${err.message}`
          : "เกิดข้อผิดพลาดในการเชื่อมต่อ"
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#0d121f] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Webhook className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                ตั้งค่า Wake-on-LAN / Webhook
              </h2>
              <p className="text-xs text-slate-400">
                สำหรับปุ่ม &quot;ปลุกเครื่อง / แจ้งแอดมินเปิดเครื่อง&quot;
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

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Webhook URL (Discord, Home Assistant, n8n, Pushcut หรือ WoL API)
            </label>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://discord.com/api/webhooks/... หรือ https://wol.yourdomain.com/wake"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-500"
            />
            <p className="mt-1.5 text-[11px] text-slate-400">
              สามารถตั้งค่าถาวรได้ผ่านตัวแปร{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-cyan-300">
                NEXT_PUBLIC_WAKE_WEBHOOK_URL
              </code>{" "}
              ใน Vercel
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              HTTP Method
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(["POST", "GET"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethodInput(m)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    methodInput === m
                      ? "border-cyan-500 bg-cyan-500/15 text-cyan-300"
                      : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  {m} {m === "POST" ? "(JSON Payload)" : "(Simple Trigger)"}
                </button>
              ))}
            </div>
          </div>

          {testStatus !== "idle" && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                testStatus === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : testStatus === "error"
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                    : "border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              {testStatus === "success" && (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              {testStatus === "error" && (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>
                {testStatus === "testing" ? "กำลังส่งทดสอบ..." : testMessage}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testStatus === "testing"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              ทดสอบ Webhook
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-xl bg-cyan-500 px-5 py-2 text-xs font-bold text-slate-950 transition hover:bg-cyan-400"
              >
                บันทึกการตั้งค่า
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
