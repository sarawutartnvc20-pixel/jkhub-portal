import { NextResponse } from "next/server";
import {
  getOhnPayConfig,
  markOhnPayEventProcessed,
  syncOhnPayBookingStatus,
} from "@/lib/jkhub/store";
import {
  isOhnPayConfigured,
  type OhnPayWebhookEvent,
  verifyOhnPayWebhookSignature,
} from "@/lib/jkhub/ohnpay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const sigHeader = req.headers.get("x-ohnpay-signature");
    const ohnpayCfg = await getOhnPayConfig();

    if (!isOhnPayConfigured(ohnpayCfg)) {
      return NextResponse.json({ ok: false, error: "OHNPAY_NOT_CONFIGURED" }, { status: 503 });
    }

    const sigCheck = verifyOhnPayWebhookSignature(rawBody, sigHeader, ohnpayCfg.webhookSecret);
    if (!sigCheck.ok) {
      console.warn("[JKHub OhnPay Webhook] Invalid signature:", sigCheck.reason);
      return NextResponse.json({ ok: false, error: sigCheck.reason }, { status: 400 });
    }

    let event: OhnPayWebhookEvent;
    try {
      event = JSON.parse(rawBody) as OhnPayWebhookEvent;
    } catch {
      return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
    }

    // Ignore events from wrong mode (live vs sandbox test)
    if (event.mode && event.mode !== ohnpayCfg.mode) {
      return NextResponse.json({ ok: true, ignored: "MODE_MISMATCH" });
    }

    if (event.eventId) {
      const firstTime = await markOhnPayEventProcessed(event.eventId);
      if (!firstTime) {
        return NextResponse.json({ ok: true, duplicate: true });
      }
    }

    const order = event.data?.order;
    const txnId = order?.transactionId;
    const orderId = order?.orderId;

    if (
      txnId &&
      (event.type === "order.paid" ||
        event.type === "order.review" ||
        event.type === "order.expired" ||
        event.type === "order.cancelled")
    ) {
      await syncOhnPayBookingStatus({
        transactionId: txnId,
        bookingId: orderId || null,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[JKHub OhnPay Webhook] error:", err);
    return NextResponse.json({ ok: false, error: "WEBHOOK_ERROR" }, { status: 500 });
  }
}
