import { NextResponse } from "next/server";
import { getBridgeSecret, safeEqual } from "@/lib/jkhub/crypto";
import { checkAndSendUpcomingReminders, drainKickRequests, saveHostHeartbeat } from "@/lib/jkhub/store";
import type { ActiveStreamItem, GameCatalog } from "@/lib/jkhub/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const expected = getBridgeSecret();
  const provided = (req.headers.get("x-bridge-secret") || "").trim();
  if (!expected || !safeEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      catalog?: GameCatalog;
      activeStreams?: ActiveStreamItem[];
      hostUrl?: string;
    };
    await saveHostHeartbeat({
      catalog: body.catalog,
      activeStreams: body.activeStreams,
      hostUrl: body.hostUrl,
    });
    const kickRequests = await drainKickRequests();
    await checkAndSendUpcomingReminders(false).catch(() => {});
    return NextResponse.json({
      ok: true,
      serverTime: Date.now(),
      kickRequests,
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /host-heartbeat error:", err);
    return NextResponse.json({ ok: false, error: "HEARTBEAT_ERROR" }, { status: 500 });
  }
}
