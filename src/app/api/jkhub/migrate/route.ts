import { NextResponse } from "next/server";
import { getBridgeSecret, safeEqual } from "@/lib/jkhub/crypto";
import {
  saveBookingsMap,
  saveCatalog,
  saveMailConfig,
  saveMember,
  saveNotifyConfig,
  saveSettings,
  saveSlipImage,
  type BookingsMap,
} from "@/lib/jkhub/store";
import type { GameCatalog, MailConfig, MemberUser, NotifyConfig, ShopSettings } from "@/lib/jkhub/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const expected = getBridgeSecret();
  const provided = (req.headers.get("x-bridge-secret") || "").trim();
  if (!expected || !safeEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      settings?: Partial<ShopSettings>;
      catalog?: GameCatalog;
      mailConfig?: Partial<MailConfig>;
      notifyConfig?: Partial<NotifyConfig>;
      members?: MemberUser[];
      bookings?: BookingsMap;
      slips?: Record<string, string>;
    };

    if (body.settings) await saveSettings(body.settings);
    if (body.catalog) await saveCatalog(body.catalog);
    if (body.mailConfig) await saveMailConfig(body.mailConfig);
    if (body.notifyConfig) await saveNotifyConfig(body.notifyConfig);

    let memberCount = 0;
    if (Array.isArray(body.members)) {
      for (const u of body.members) {
        if (!u || !u.id || !u.email) continue;
        await saveMember({
          ...u,
          email: String(u.email).toLowerCase(),
          loyaltyHours: Math.max(0, Number(u.loyaltyHours || 0)),
          freeHours: Math.max(0, Number(u.freeHours || 0)),
        });
        memberCount += 1;
      }
    }

    if (body.bookings) {
      await saveBookingsMap(body.bookings);
    }

    if (body.slips && typeof body.slips === "object") {
      for (const [bid, dataUrl] of Object.entries(body.slips)) {
        if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) {
          await saveSlipImage(bid, dataUrl);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      migratedMembers: memberCount,
    });
  } catch (err) {
    console.error("[JKHub Cloud] POST /migrate error:", err);
    return NextResponse.json({ ok: false, error: "MIGRATE_ERROR" }, { status: 500 });
  }
}
