import { NextResponse } from "next/server";
import {
  buildSnapshot,
  getAuthenticatedAdmin,
  getAuthenticatedMember,
  getBookingsMap,
  saveBookingsMap,
  slotOwnedBy,
  updateMemberHistoryStatus,
} from "@/lib/jkhub/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const [admin, member] = await Promise.all([
      getAuthenticatedAdmin(req),
      getAuthenticatedMember(req),
    ]);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      ticketId?: string;
    };
    const bookingId = String(body.bookingId || "");
    if (!bookingId) {
      return NextResponse.json({ ok: false, message: "missing bookingId" }, { status: 400 });
    }
    const bookings = await getBookingsMap();
    let removed = 0;
    let targetMemberId: string | null = null;
    for (const d of Object.keys(bookings)) {
      const dm = bookings[d];
      if (!dm) continue;
      for (const h of Object.keys(dm)) {
        const s = dm[h];
        if (s && s.bookingId === bookingId) {
          if (admin || (slotOwnedBy(s, member?.id || null, body.ticketId) && s.status === "PENDING")) {
            if (!targetMemberId && s.memberId) targetMemberId = s.memberId;
            delete dm[h];
            removed += 1;
          }
        }
      }
    }
    if (!removed) {
      return NextResponse.json(
        { ok: false, message: "ไม่สามารถยกเลิกรายการนี้ได้" },
        { status: 403 }
      );
    }
    await saveBookingsMap(bookings);
    await updateMemberHistoryStatus(targetMemberId, bookingId, "CANCELLED");
    return NextResponse.json({
      ok: true,
      state: await buildSnapshot(admin, member),
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /cancel-booking error:", err);
    return NextResponse.json({ ok: false, message: "ยกเลิกรายการไม่สำเร็จ" }, { status: 500 });
  }
}
