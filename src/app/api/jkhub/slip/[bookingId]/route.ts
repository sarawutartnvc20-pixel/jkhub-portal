import { NextResponse } from "next/server";
import { getAuthenticatedAdmin, getSlipImage } from "@/lib/jkhub/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: Request,
  context: { params: Promise<{ bookingId: string }> }
) {
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ ok: false, message: "Admin only" }, { status: 401 });
  }
  const { bookingId } = await context.params;
  const cleanId = String(bookingId || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!cleanId) {
    return NextResponse.json({ ok: false, message: "Invalid bookingId" }, { status: 400 });
  }
  const slipDataUrl = await getSlipImage(cleanId);
  if (!slipDataUrl) {
    return NextResponse.json({ ok: false, message: "ไม่พบรูปสลิปสำหรับรายการนี้" }, { status: 404 });
  }
  return NextResponse.json(
    { ok: true, bookingId: cleanId, slipDataUrl },
    { headers: { "Cache-Control": "no-store" } }
  );
}
