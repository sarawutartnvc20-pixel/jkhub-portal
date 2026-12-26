import crypto from "crypto";
import type { OhnPayConfig } from "./types";

export const OHNPAY_LIVE_BASE = "https://api.ohnpay.com";
export const OHNPAY_SANDBOX_BASE = "https://sandbox-api.ohnpay.com";

export interface OhnPayOrderPayment {
  method?: string;
  payOption?: string;
  paidAmount?: string;
  reference?: string;
  senderBank?: string;
  senderName?: string;
  transferredAt?: string;
}

export interface OhnPayOrder {
  transactionId: string;
  orderId: string;
  status: "PENDING" | "VERIFYING" | "REVIEW" | "PAID" | "EXPIRED" | "CANCELLED" | string;
  description?: string | null;
  amount: string;
  fee?: string;
  totalAmount: string;
  currency?: string;
  paymentUrl?: string;
  slipAttempts?: number;
  payment?: OhnPayOrderPayment | null;
  createdAt?: string;
  expiresAt?: string;
  paidAt?: string | null;
}

export interface OhnPayWebhookEvent {
  eventId: string;
  type: "order.review" | "order.paid" | "order.expired" | "order.cancelled" | "order.refunded" | string;
  mode: "live" | "test";
  createdAt: string;
  data: {
    order: OhnPayOrder;
  };
}

export interface OhnPayPayOptionEntry {
  option: string;
  requires?: string[];
}

export interface OhnPayPayOptionsResponse {
  acceptingOrders?: boolean;
  limits?: { minTotalAmount?: string; maxTotalAmount?: string };
  payOptions?: OhnPayPayOptionEntry[];
}

export function isOhnPayConfigured(cfg: OhnPayConfig | null | undefined): boolean {
  return Boolean(cfg && cfg.enabled && cfg.apiKey?.trim() && cfg.secretKey?.trim());
}

export function getOhnPayBaseUrl(mode: "live" | "test"): string {
  return mode === "test" ? OHNPAY_SANDBOX_BASE : OHNPAY_LIVE_BASE;
}

function hmacSha256Hex(secret: string, message: string): string {
  return crypto.createHmac("sha256", secret).update(message, "utf8").digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a.toLowerCase(), "utf8");
  const bb = Buffer.from(b.toLowerCase(), "utf8");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export class OhnPayApiError extends Error {
  code: string;
  status: number;
  requestId?: string;
  constructor(message: string, code = "OHNPAY_ERROR", status = 500, requestId?: string) {
    super(message);
    this.name = "OhnPayApiError";
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

export async function ohnpayRequest<T>(
  cfg: OhnPayConfig,
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>
): Promise<T> {
  const apiKey = cfg.apiKey.trim();
  const secretKey = cfg.secretKey.trim();
  if (!apiKey || !secretKey) {
    throw new OhnPayApiError("ยังไม่ได้ตั้งค่า API Key หรือ Secret Key ของ OhnPay", "NOT_CONFIGURED", 400);
  }
  const rawBody = body === undefined ? "" : JSON.stringify(body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const message = `${timestamp}.${method}.${path}.${rawBody}`;
  const signature = hmacSha256Hex(secretKey, message);

  const url = `${getOhnPayBaseUrl(cfg.mode)}${path}`;
  const res = await fetch(url, {
    method,
    body: rawBody || undefined,
    headers: {
      ...(rawBody ? { "Content-Type": "application/json" } : {}),
      "X-Api-Key": apiKey,
      "X-Timestamp": timestamp,
      "X-Signature": signature,
    },
    signal: AbortSignal.timeout(12000),
  });

  const text = await res.text();
  let json: { success?: boolean; data?: T; error?: { code?: string; message?: string; requestId?: string } } | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    throw new OhnPayApiError(`OhnPay ตอบกลับไม่ถูกต้อง (HTTP ${res.status})`, "BAD_RESPONSE", res.status);
  }

  if (!res.ok || !json?.success || json.data === undefined) {
    const err = json?.error;
    throw new OhnPayApiError(
      err?.message || `OhnPay error (HTTP ${res.status})`,
      err?.code || "OHNPAY_ERROR",
      res.status,
      err?.requestId
    );
  }
  return json.data;
}

export async function listOhnPayOptions(cfg: OhnPayConfig): Promise<OhnPayPayOptionsResponse> {
  return ohnpayRequest<OhnPayPayOptionsResponse>(cfg, "GET", "/v1/pay-options");
}

export async function createOhnPayOrder(
  cfg: OhnPayConfig,
  params: {
    orderId: string;
    amountBaht: number;
    description: string;
    redirectUrl: string;
    webhookUrl: string;
    customer?: { name?: string; email?: string; phone?: string };
    metadata?: Record<string, string>;
  }
): Promise<OhnPayOrder> {
  const payload: Record<string, unknown> = {
    orderId: params.orderId,
    amount: Number(params.amountBaht).toFixed(2),
    description: params.description.slice(0, 120),
    redirectUrl: params.redirectUrl,
    webhookUrl: params.webhookUrl,
  };
  if (params.customer) {
    const c: Record<string, string> = {};
    if (params.customer.name) c.name = params.customer.name.slice(0, 80);
    if (params.customer.email) c.email = params.customer.email.slice(0, 120);
    if (params.customer.phone) c.phone = params.customer.phone.slice(0, 32);
    if (Object.keys(c).length > 0) payload.customer = c;
  }
  if (params.metadata) {
    payload.metadata = params.metadata;
  }
  const wanted = Array.isArray(cfg.paymentMethods)
    ? cfg.paymentMethods.map((m) => String(m).trim().toUpperCase()).filter(Boolean)
    : [];
  if (wanted.length > 0) {
    // TRUEMONEY_WALLET requires SLIP per OhnPay spec
    if (wanted.includes("TRUEMONEY_WALLET") && !wanted.includes("SLIP")) {
      wanted.unshift("SLIP");
    }
    payload.paymentMethods = [...new Set(wanted)];
  }
  return ohnpayRequest<OhnPayOrder>(cfg, "POST", "/v1/orders", payload);
}

export async function retrieveOhnPayOrder(cfg: OhnPayConfig, transactionId: string): Promise<OhnPayOrder> {
  return ohnpayRequest<OhnPayOrder>(cfg, "GET", `/v1/orders/${encodeURIComponent(transactionId)}`);
}

export function verifyOhnPayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  maxSkewSeconds = 300
): { ok: true } | { ok: false; reason: string } {
  if (!webhookSecret?.trim()) {
    return { ok: false, reason: "WEBHOOK_SECRET_NOT_SET" };
  }
  if (!signatureHeader) {
    return { ok: false, reason: "MISSING_SIGNATURE_HEADER" };
  }
  let t = "";
  let v1 = "";
  for (const part of signatureHeader.split(",")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === "t") t = v;
    if (k === "v1") v1 = v;
  }
  if (!t || !v1 || !/^\d+$/.test(t)) {
    return { ok: false, reason: "MALFORMED_SIGNATURE_HEADER" };
  }
  const ts = Number(t);
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > maxSkewSeconds) {
    return { ok: false, reason: "SIGNATURE_EXPIRED" };
  }
  const expected = hmacSha256Hex(webhookSecret.trim(), `${t}.${rawBody}`);
  if (!timingSafeHexEqual(expected, v1)) {
    return { ok: false, reason: "SIGNATURE_MISMATCH" };
  }
  return { ok: true };
}
