import { NextResponse } from "next/server";
import {
  findActiveSessionWindow,
  getAuthenticatedAdmin,
  getAuthenticatedMember,
  getBookingsMap,
  getCatalog,
  getHostStatus,
  saveBookingsMap,
} from "@/lib/jkhub/store";
import { getBridgeSecret, signStreamToken } from "@/lib/jkhub/crypto";
import { getBangkokParts } from "@/lib/jkhub/time";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const [admin, member, hostStatus, catalog, bookings] = await Promise.all([
      getAuthenticatedAdmin(req),
      getAuthenticatedMember(req),
      getHostStatus(),
      getCatalog(),
      getBookingsMap(),
    ]);

    const body = (await req.json().catch(() => ({}))) as {
      ticketId?: string;
      hostId?: number;
      appId?: number;
      gameTitle?: string;
    };

    const ticketId = String(body.ticketId || "");
    const memberId = member ? member.id : null;
    const isAdmin = Boolean(admin);

    const activeWin = findActiveSessionWindow(bookings, memberId, ticketId, Date.now());
    if (!isAdmin && !activeWin) {
      return NextResponse.json(
        {
          ok: false,
          message: "ยังไม่ถึงเวลาที่จอง หรือรายการยังไม่ถูกอนุมัติ กรุณาจองชั่วโมงปัจจุบันก่อนเข้าเล่น",
        },
        { status: 403 }
      );
    }

    if (!hostStatus.online) {
      return NextResponse.json(
        {
          ok: false,
          error: "HOST_OFFLINE",
          message:
            "🌙 เครื่องเกมกำลังพักอยู่ (Standby) — แอดมินได้รับแจ้งเตือนแล้ว กรุณารอสักครู่เมื่อเปิดเครื่องแล้วปุ่มจะเปลี่ยนเป็นสีเขียวทันทีครับ",
        },
        { status: 503 }
      );
    }

    const secret = getBridgeSecret();
    if (!secret) {
      return NextResponse.json(
        { ok: false, message: "ระบบยังไม่ได้ตั้งค่า STREAM_BRIDGE_SECRET" },
        { status: 503 }
      );
    }

    if (activeWin) {
      activeWin.currentSlot.status = "PLAYING";
      activeWin.currentSlot.lastHeartbeat = Date.now();
      if (ticketId) activeWin.currentSlot.clientTicketId = ticketId;
      await saveBookingsMap(bookings);
    }

    const bkk = getBangkokParts();
    const hostId = body.hostId != null ? Number(body.hostId) : catalog.defaultHostId;
    const appId = body.appId != null ? Number(body.appId) : catalog.defaultAppId;
    const gameTitle = String(
      body.gameTitle || activeWin?.currentSlot.gameTitle || catalog.defaultGameTitle || "GTA VI"
    );

    const token = signStreamToken(
      {
        bookingId: activeWin?.currentSlot.bookingId || null,
        bookingDate: activeWin?.currentSlot.date || bkk.dateStr,
        bookingHour: activeWin?.startHour ?? bkk.hour,
        endHour: activeWin?.endHour ?? null,
        endMs: activeWin ? activeWin.endMs : Date.now() + 6 * 3600 * 1000,
        memberId,
        ticketId,
        displayName:
          activeWin?.currentSlot.playerName ||
          member?.displayName ||
          (isAdmin ? "Admin" : "Player"),
        hostId,
        appId,
        gameTitle,
        isAdmin: isAdmin && !activeWin,
        exp: Date.now() + 120_000, // 2-minute one-shot redirect token
      },
      secret
    );

    const baseUrl = hostStatus.hostUrl.replace(/\/+$/, "");
    const redirectUrl = `${baseUrl}/api/jkhub/bridge-enter?token=${encodeURIComponent(token)}`;

    return NextResponse.json({
      ok: true,
      redirectUrl,
      streamUrl: redirectUrl,
      endMs: activeWin ? activeWin.endMs : null,
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /enter-stream error:", err);
    return NextResponse.json(
      { ok: false, message: "ไม่สามารถสร้างลิงก์เข้าเล่นเกมได้" },
      { status: 500 }
    );
  }
}
