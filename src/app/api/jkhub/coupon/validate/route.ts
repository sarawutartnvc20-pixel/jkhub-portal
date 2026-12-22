import { NextResponse } from "next/server";
import {
  getAuthenticatedMember,
  getSettings,
  validateCouponForBooking,
} from "@/lib/jkhub/store";
import { calculatePackagePrice } from "@/lib/jkhub/time";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const [member, settings] = await Promise.all([
      getAuthenticatedMember(req),
      getSettings(),
    ]);
    const body = (await req.json().catch(() => ({}))) as {
      code?: string;
      hoursCount?: number;
    };
    const hoursCount = Math.max(1, Math.min(12, Number(body.hoursCount || 1)));
    const pricing = calculatePackagePrice(hoursCount, settings.pricePerHour);
    const result = await validateCouponForBooking({
      code: String(body.code || ""),
      baseTotal: pricing.total,
      hoursCount,
      member,
    });
    return NextResponse.json({
      ok: result.valid,
      ...result,
      pricing,
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /coupon/validate error:", err);
    return NextResponse.json(
      { ok: false, valid: false, reason: "ตรวจสอบโค้ดส่วนลดไม่สำเร็จ", discountAmount: 0, finalTotal: 0 },
      { status: 500 }
    );
  }
}
