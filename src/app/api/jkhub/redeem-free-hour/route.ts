import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  buildSnapshot,
  getAuthenticatedAdmin,
  getAuthenticatedMember,
  getBookingsMap,
  getCatalog,
  getHostStatus,
  getMailConfig,
  getMemberById,
  getNotifyConfig,
  getSettings,
  recordMemberHistory,
  saveBookingsMap,
  saveMember,
} from "@/lib/jkhub/store";
import { getBangkokParts, getDateStrOffset } from "@/lib/jkhub/time";
import { notifyAdminNewSlipAll } from "@/lib/jkhub/notify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const [admin, member] = await Promise.all([
      getAuthenticatedAdmin(req),
      getAuthenticatedMember(req),
    ]);
    if (!member) {
      return NextResponse.json(
        {
          ok: false,
          error: "MEMBER_LOGIN_REQUIRED",
          message: "กรุณาเข้าสู่ระบบสมาชิกก่อนใช้สิทธิ์ชั่วโมงฟรี",
        },
        { status: 401 }
      );
    }

    const u = await getMemberById(member.id);
    if (!u || Math.max(0, Number(u.freeHours || 0)) < 1) {
      return NextResponse.json(
        {
          ok: false,
          message: "คุณยังไม่มีสิทธิ์ชั่วโมงฟรี (สะสมครบ 10 ชม. หรือจองแพ็ก 10 ชม. เพื่อรับฟรี 1 ชม.)",
        },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      date?: string;
      hour?: number;
      ticketId?: string;
      gameTitle?: string;
    };

    const dateStr = String(body.date || "");
    const today = getDateStrOffset(0);
    const allowedDates = Array.from({ length: 7 }, (_, i) => getDateStrOffset(i));
    if (!allowedDates.includes(dateStr)) {
      return NextResponse.json(
        { ok: false, message: "จองล่วงหน้าได้สูงสุด 7 วันนับจากวันนี้" },
        { status: 400 }
      );
    }

    const hour = Number(body.hour);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      return NextResponse.json({ ok: false, message: "ชั่วโมงไม่ถูกต้อง" }, { status: 400 });
    }

    const now = Date.now();
    const bkk = getBangkokParts(now);
    if (dateStr === today && hour < bkk.hour) {
      return NextResponse.json(
        { ok: false, message: "ชั่วโมงนี้ผ่านไปแล้ว" },
        { status: 400 }
      );
    }

    const [bookings, catalog, settings, hostStatus] = await Promise.all([
      getBookingsMap(),
      getCatalog(),
      getSettings(),
      getHostStatus(),
    ]);
    if (!bookings[dateStr]) bookings[dateStr] = {};
    if (bookings[dateStr][String(hour)]) {
      return NextResponse.json(
        { ok: false, message: "ชั่วโมงนี้ถูกจองไปแล้ว กรุณาเลือกช่องว่างอื่น" },
        { status: 409 }
      );
    }

    u.freeHours = Math.max(0, Number(u.freeHours || 0)) - 1;
    u.totalBookings = Number(u.totalBookings || 0) + 1;
    await saveMember(u);

    const bookingId = "bkf_" + crypto.randomBytes(6).toString("hex");
    bookings[dateStr][String(hour)] = {
      bookingId,
      memberId: u.id,
      ticketId: String(body.ticketId || crypto.randomBytes(12).toString("hex")).slice(0, 64),
      playerName: u.displayName,
      email: u.email,
      contact: u.phone || "",
      date: dateStr,
      hour,
      status: "CONFIRMED",
      amount: 0,
      hoursCount: 1,
      paymentMethod: "FREE_CREDIT",
      loyaltyAwarded: true,
      hasSlip: false,
      slipDataUrl: null,
      gameTitle: String(body.gameTitle || catalog.defaultGameTitle || "GTA VI").slice(0, 64),
      reminder10mSent: false,
      createdAt: now,
      expiresAt: null,
      lastHeartbeat: now,
    };
    await saveBookingsMap(bookings);

    await recordMemberHistory(u.id, {
      bookingId,
      date: dateStr,
      hours: [hour],
      hoursCount: 1,
      amount: 0,
      paymentMethod: "FREE_CREDIT",
      gameTitle: String(body.gameTitle || catalog.defaultGameTitle || "GTA VI").slice(0, 64),
      status: "CONFIRMED",
      createdAt: now,
      updatedAt: now,
    });

    // Notify admin politely so they know to turn on the PC if it's currently sleeping!
    const [notifyCfg, mailCfg] = await Promise.all([getNotifyConfig(), getMailConfig()]);
    try {
      await notifyAdminNewSlipAll(
        {
          bookingId,
          playerName: `${u.displayName} (ใช้สิทธิ์ฟรี 1 ชม.)`,
          email: u.email,
          contact: u.phone,
          date: dateStr,
          hours: [hour],
          hoursCount: 1,
          amount: 0,
          slipDataUrl: null,
          hostOnline: hostStatus.online,
          shopName: settings.shopName,
        },
        notifyCfg,
        mailCfg,
        "all"
      );
    } catch {
      // ignore alert failures for free credit redemption
    }

    return NextResponse.json({
      ok: true,
      bookingId,
      status: "CONFIRMED",
      remainingFreeHours: u.freeHours,
      state: await buildSnapshot(admin, u),
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /redeem-free-hour error:", err);
    return NextResponse.json(
      { ok: false, message: "ใช้สิทธิ์ชั่วโมงฟรีไม่สำเร็จ" },
      { status: 500 }
    );
  }
}
