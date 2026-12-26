import { NextResponse } from "next/server";
import {
  buildSnapshot,
  getAuthenticatedAdmin,
  getAuthenticatedMember,
  syncOhnPayBookingStatus,
} from "@/lib/jkhub/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const bookingId = (url.searchParams.get("bookingId") || url.searchParams.get("orderId") || "").trim();
    const transactionId = (url.searchParams.get("transactionId") || "").trim();

    if (!bookingId && !transactionId) {
      return NextResponse.json(
        { ok: false, message: "ระบุ bookingId หรือ transactionId ไม่ครบ" },
        { status: 400 }
      );
    }

    const [admin, member] = await Promise.all([
      getAuthenticatedAdmin(req),
      getAuthenticatedMember(req),
    ]);

    const syncRes = await syncOhnPayBookingStatus({
      bookingId: bookingId || null,
      transactionId: transactionId || null,
    });

    const state = await buildSnapshot(admin, member);
    return NextResponse.json(
      {
        ok: syncRes.ok,
        bookingId: syncRes.bookingId,
        transactionId: syncRes.transactionId,
        ohnpayStatus: syncRes.ohnpayStatus,
        bookingStatus: syncRes.bookingStatus,
        paid: syncRes.paid,
        transitioned: syncRes.transitioned,
        reason: syncRes.reason,
        state,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[JKHub OhnPay Status] error:", err);
    return NextResponse.json(
      { ok: false, message: "ตรวจสอบสถานะ OhnPay ไม่สำเร็จ กรุณาลองใหม่" },
      { status: 500 }
    );
  }
}
