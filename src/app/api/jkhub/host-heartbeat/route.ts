import { NextResponse } from "next/server";
import { getBridgeSecret, safeEqual } from "@/lib/jkhub/crypto";
import {
  checkAndSendUpcomingReminders,
  drainKickRequests,
  getBookingsMap,
  recordMemberHistory,
  saveBookingsMap,
  saveHostHeartbeat,
  saveSlipImage,
} from "@/lib/jkhub/store";
import type { ActiveStreamItem, BookingSlot, GameCatalog } from "@/lib/jkhub/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const expected = getBridgeSecret();
  const provided = (req.headers.get("x-bridge-secret") || "").trim();
  if (!expected || !safeEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      catalog?: GameCatalog;
      activeStreams?: ActiveStreamItem[];
      hostUrl?: string;
      syncSlots?: Array<BookingSlot & { slipDataUrl?: string | null }>;
    };
    await saveHostHeartbeat({
      catalog: body.catalog,
      activeStreams: body.activeStreams,
      hostUrl: body.hostUrl,
    });

    // Sync any booking created on the legacy PC host directly into Cloud Redis so nothing is ever split-brain
    let syncedCount = 0;
    if (Array.isArray(body.syncSlots) && body.syncSlots.length > 0) {
      const bookings = await getBookingsMap();
      const seenHistory = new Set<string>();
      for (const raw of body.syncSlots) {
        if (!raw || !raw.bookingId || !raw.date || raw.hour == null) continue;
        if (!bookings[raw.date]) bookings[raw.date] = {};
        if (bookings[raw.date][String(raw.hour)]) continue;
        const hasSlip = Boolean(raw.slipDataUrl && raw.slipDataUrl.startsWith("data:image/"));
        if (hasSlip && raw.slipDataUrl) {
          await saveSlipImage(raw.bookingId, raw.slipDataUrl);
        }
        bookings[raw.date][String(raw.hour)] = {
          ...raw,
          hasSlip: hasSlip || Boolean(raw.hasSlip),
          slipDataUrl: null,
        };
        syncedCount += 1;
        if (raw.memberId && !seenHistory.has(raw.bookingId)) {
          seenHistory.add(raw.bookingId);
          const hrs = body.syncSlots
            .filter((x) => x && x.bookingId === raw.bookingId)
            .map((x) => Number(x.hour))
            .sort((a, b) => a - b);
          await recordMemberHistory(raw.memberId, {
            bookingId: raw.bookingId,
            date: raw.date,
            hours: hrs,
            hoursCount: hrs.length || Number(raw.hoursCount || 1),
            amount: Number(raw.amount || 0),
            paymentMethod: raw.paymentMethod || "PROMPTPAY",
            gameTitle: raw.gameTitle || "GTA VI",
            status: raw.status || "PENDING",
            createdAt: Number(raw.createdAt || Date.now()),
            updatedAt: Date.now(),
          });
        }
      }
      if (syncedCount > 0) {
        await saveBookingsMap(bookings);
      }
    }

    const kickRequests = await drainKickRequests();
    await checkAndSendUpcomingReminders(false).catch(() => {});
    return NextResponse.json({
      ok: true,
      serverTime: Date.now(),
      kickRequests,
      syncedCount,
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /host-heartbeat error:", err);
    return NextResponse.json({ ok: false, error: "HEARTBEAT_ERROR" }, { status: 500 });
  }
}
