import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  applyLoyaltyAward,
  buildSnapshot,
  consumeCouponUsage,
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
  saveSlipImage,
  validateCouponForBooking,
} from "@/lib/jkhub/store";
import {
  calculatePackagePrice,
  getBangkokParts,
  getDateStrOffset,
  slotEndEpochMs,
} from "@/lib/jkhub/time";
import { notifyAdminNewSlipAll } from "@/lib/jkhub/notify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const [admin, member] = await Promise.all([
      getAuthenticatedAdmin(req),
      getAuthenticatedMember(req),
    ]);

    if (!member && !admin) {
      return NextResponse.json(
        {
          ok: false,
          error: "MEMBER_LOGIN_REQUIRED",
          message: "กรุณาเข้าสู่ระบบสมาชิก (ยืนยัน OTP) ก่อนทำการจองคิว",
        },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      date?: string;
      hours?: number[];
      playerName?: string;
      contact?: string;
      ticketId?: string;
      slipDataUrl?: string | null;
      gameTitle?: string;
      couponCode?: string;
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

    const hours = Array.isArray(body.hours)
      ? [...new Set(body.hours.map(Number).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))].sort((a, b) => a - b)
      : [];
    if (hours.length === 0 || hours.length > 12) {
      return NextResponse.json(
        { ok: false, message: "กรุณาเลือกชั่วโมงที่ต้องการ (1–12 ชม.)" },
        { status: 400 }
      );
    }

    const now = Date.now();
    const bkk = getBangkokParts(now);
    const [settings, catalog, bookings, hostStatus] = await Promise.all([
      getSettings(),
      getCatalog(),
      getBookingsMap(),
      getHostStatus(),
    ]);

    if (!bookings[dateStr]) bookings[dateStr] = {};
    for (const h of hours) {
      if (dateStr === today && h < bkk.hour) {
        return NextResponse.json(
          { ok: false, message: `เวลา ${String(h).padStart(2, "0")}:00 ผ่านไปแล้ว` },
          { status: 400 }
        );
      }
      if (bookings[dateStr][String(h)]) {
        return NextResponse.json(
          {
            ok: false,
            message: `ช่วงเวลา ${String(h).padStart(2, "0")}:00 ถูกจองไปแล้ว กรุณาเลือกชั่วโมงอื่น`,
          },
          { status: 409 }
        );
      }
    }

    const memberId = member ? member.id : null;
    const playerName = member
      ? member.displayName
      : String(body.playerName || admin?.username || "Admin").trim().slice(0, 48);
    const email = member ? member.email : "";
    const contact = member ? member.phone : String(body.contact || "").trim().slice(0, 64);
    const ticketId = String(body.ticketId || crypto.randomBytes(12).toString("hex")).slice(0, 64);

    const pricing = calculatePackagePrice(hours.length, settings.pricePerHour);
    let totalAmount = pricing.total;
    let appliedCouponCode: string | null = null;
    let discountAmount = 0;

    if (body.couponCode && String(body.couponCode).trim()) {
      const check = await validateCouponForBooking({
        code: String(body.couponCode),
        baseTotal: pricing.total,
        hoursCount: hours.length,
        member,
      });
      if (!check.valid || !check.code) {
        return NextResponse.json(
          { ok: false, message: check.reason || "โค้ดส่วนลดไม่สามารถใช้งานได้" },
          { status: 400 }
        );
      }
      appliedCouponCode = check.code;
      discountAmount = check.discountAmount;
      totalAmount = check.finalTotal;
    }

    const rawSlip =
      typeof body.slipDataUrl === "string" && body.slipDataUrl.startsWith("data:image/")
        ? body.slipDataUrl.slice(0, 650000)
        : null;

    const bookingId = "bk_" + crypto.randomBytes(6).toString("hex");
    const isInstant = Boolean(settings.autoApprove) || totalAmount <= 0;
    const status = isInstant ? "CONFIRMED" : "PENDING";
    const lastBookedHour = hours[hours.length - 1];
    const expiresAt = isInstant
      ? null
      : slotEndEpochMs(dateStr, lastBookedHour) + 2 * 3600 * 1000;
    const gameTitle = String(body.gameTitle || catalog.defaultGameTitle || "GTA VI").slice(0, 64);

    if (rawSlip) {
      await saveSlipImage(bookingId, rawSlip);
    }

    hours.forEach((h) => {
      bookings[dateStr][String(h)] = {
        bookingId,
        memberId,
        ticketId,
        playerName,
        email,
        contact,
        date: dateStr,
        hour: h,
        status,
        amount: totalAmount,
        hoursCount: hours.length,
        hasSlip: Boolean(rawSlip),
        slipDataUrl: null,
        loyaltyAwarded: isInstant && totalAmount > 0,
        gameTitle,
        couponCode: appliedCouponCode,
        discountAmount,
        reminder10mSent: false,
        adminReminder10mSent: false,
        customerReminder10mSent: false,
        createdAt: now,
        expiresAt,
        lastHeartbeat: now,
      };
    });

    await saveBookingsMap(bookings);

    if (appliedCouponCode) {
      await consumeCouponUsage(appliedCouponCode, memberId, hours.length);
    }

    await recordMemberHistory(memberId, {
      bookingId,
      date: dateStr,
      hours,
      hoursCount: hours.length,
      amount: totalAmount,
      discountAmount,
      couponCode: appliedCouponCode,
      paymentMethod: totalAmount <= 0 ? (appliedCouponCode ? "COUPON_FREE" : "FREE") : "PROMPTPAY",
      gameTitle,
      status,
      createdAt: now,
      updatedAt: now,
    });

    if (memberId && isInstant) {
      const u = await getMemberById(memberId);
      if (u) {
        u.totalBookings = Number(u.totalBookings || 0) + 1;
        u.totalSpent = Number(u.totalSpent || 0) + totalAmount;
        if (totalAmount > 0) applyLoyaltyAward(u, hours.length);
        await saveMember(u);
      }
    }

    // AWAIT notifications on Vercel Serverless so alerts ALWAYS deliver before lambda freezes!
    if (!isInstant) {
      const [notifyCfg, mailCfg] = await Promise.all([
        getNotifyConfig(),
        getMailConfig(),
      ]);
      try {
        await notifyAdminNewSlipAll(
          {
            bookingId,
            playerName,
            email,
            contact,
            date: dateStr,
            hours,
            hoursCount: hours.length,
            amount: totalAmount,
            slipDataUrl: rawSlip,
            hostOnline: hostStatus.online,
            shopName: settings.shopName,
          },
          notifyCfg,
          mailCfg,
          "all"
        );
      } catch (e) {
        console.warn("[JKHub Cloud] notify error:", e);
      }
    }

    const freshMember = memberId ? await getMemberById(memberId) : null;
    const snap = await buildSnapshot(admin, freshMember);
    return NextResponse.json({
      ok: true,
      bookingId,
      status,
      amount: totalAmount,
      discountAmount,
      couponCode: appliedCouponCode,
      pricing,
      state: snap,
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /book error:", err);
    return NextResponse.json(
      { ok: false, message: "เกิดข้อผิดพลาดในการจองคิว กรุณาลองใหม่" },
      { status: 500 }
    );
  }
}
