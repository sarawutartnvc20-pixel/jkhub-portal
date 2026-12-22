import { NextResponse } from "next/server";
import {
  buildSnapshot,
  checkAndSendUpcomingReminders,
  getAuthenticatedAdmin,
  getAuthenticatedMember,
} from "@/lib/jkhub/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    // Non-blocking T-10m reminder sweep guarded by a 45s Redis lock
    await checkAndSendUpcomingReminders(false).catch(() => {});
    const [admin, member] = await Promise.all([
      getAuthenticatedAdmin(req),
      getAuthenticatedMember(req),
    ]);
    const snap = await buildSnapshot(admin, member);
    return NextResponse.json(snap, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
      },
    });
  } catch (err) {
    console.error("[JKHub Cloud] GET /state error:", err);
    return NextResponse.json(
      { ok: false, error: "STATE_ERROR", message: "ไม่สามารถโหลดข้อมูลตารางคิวได้" },
      { status: 500 }
    );
  }
}
