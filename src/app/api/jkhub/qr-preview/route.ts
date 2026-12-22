import { NextResponse } from "next/server";
import {
  getAuthenticatedMember,
  getSettings,
  validateCouponForBooking,
} from "@/lib/jkhub/store";
import { calculatePackagePrice } from "@/lib/jkhub/time";
import { generatePromptPayPayload } from "@/lib/jkhub/promptpay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      hoursCount?: number;
      couponCode?: string;
    };
    const [settings, member] = await Promise.all([
      getSettings(),
      getAuthenticatedMember(req),
    ]);
    const hoursCount = Math.max(1, Math.min(12, Number(body.hoursCount || 1)));
    const pricing = calculatePackagePrice(hoursCount, settings.pricePerHour);
    let amount = pricing.total;
    let couponApplied: {
      code: string;
      discountAmount: number;
      note: string;
    } | null = null;
    let couponError: string | null = null;

    if (body.couponCode && String(body.couponCode).trim()) {
      const check = await validateCouponForBooking({
        code: String(body.couponCode),
        baseTotal: pricing.total,
        hoursCount,
        member,
      });
      if (check.valid && check.code) {
        amount = check.finalTotal;
        couponApplied = {
          code: check.code,
          discountAmount: check.discountAmount,
          note: check.coupon?.note || "",
        };
      } else {
        couponError = check.reason || "โค้ดส่วนลดไม่ถูกต้อง";
      }
    }

    const payload = generatePromptPayPayload(settings.promptPayId, amount);
    return NextResponse.json({
      ok: true,
      amount,
      baseAmount: pricing.total,
      pricing,
      couponApplied,
      couponError,
      promptPayId: settings.promptPayId,
      promptPayName: settings.promptPayName,
      payload,
      autoApprove: Boolean(settings.autoApprove),
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /qr-preview error:", err);
    return NextResponse.json({ ok: false, message: "สร้าง QR ไม่สำเร็จ" }, { status: 500 });
  }
}
