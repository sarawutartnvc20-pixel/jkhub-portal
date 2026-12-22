import { NextResponse } from "next/server";
import { checkAndSendUpcomingReminders } from "@/lib/jkhub/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const res = await checkAndSendUpcomingReminders(true);
    return NextResponse.json({ ok: true, ...res, serverTime: Date.now() });
  } catch (err) {
    console.error("[JKHub Cloud] GET /cron/reminders error:", err);
    return NextResponse.json({ ok: false, error: "REMINDER_ERROR" }, { status: 500 });
  }
}

export async function POST() {
  return GET();
}
