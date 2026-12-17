import { NextRequest, NextResponse } from "next/server";
import {
  getQueueFullStatus,
  setQueueFullStatus,
  verifyAdminPin,
} from "@/lib/queue-full-store";

export const dynamic = "force-dynamic";

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
};

export async function GET() {
  const status = await getQueueFullStatus();
  return NextResponse.json(status, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      pin?: string;
      action?: "verify" | "set";
      queueFull?: boolean;
    };

    const pin = typeof body?.pin === "string" ? body.pin : "";
    if (!verifyAdminPin(pin)) {
      return NextResponse.json(
        { ok: false, error: "รหัสผ่านไม่ถูกต้อง" },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    if (body.action === "verify") {
      const current = await getQueueFullStatus();
      return NextResponse.json(
        { ok: true, ...current },
        { headers: NO_CACHE_HEADERS }
      );
    }

    if (typeof body.queueFull !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "ข้อมูลสถานะสวิตช์ไม่ถูกต้อง" },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const updated = await setQueueFullStatus(body.queueFull);
    return NextResponse.json(
      { ok: true, ...updated },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    console.error("[JKHub] /api/queue-full POST error:", err);
    return NextResponse.json(
      { ok: false, error: "เกิดข้อผิดพลาดในการบันทึกสถานะ" },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
