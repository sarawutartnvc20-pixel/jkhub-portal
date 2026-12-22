import { NextResponse } from "next/server";
import { getSettings } from "@/lib/jkhub/store";
import { calculatePackagePrice } from "@/lib/jkhub/time";
import { generatePromptPayPayload } from "@/lib/jkhub/promptpay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { hoursCount?: number };
    const settings = await getSettings();
    const hoursCount = Math.max(1, Math.min(12, Number(body.hoursCount || 1)));
    const pricing = calculatePackagePrice(hoursCount, settings.pricePerHour);
    const amount = pricing.total;
    const payload = generatePromptPayPayload(settings.promptPayId, amount);
    return NextResponse.json({
      ok: true,
      amount,
      pricing,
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
