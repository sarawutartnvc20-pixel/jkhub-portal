import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  buildClearCookie,
  buildSessionCookie,
  parseCookieHeader,
} from "@/lib/jkhub/crypto";
import {
  applyLoyaltyAward,
  buildSnapshot,
  createAdminSession,
  getAuthenticatedAdmin,
  getAuthenticatedMember,
  getBookingsMap,
  getCatalog,
  getHostStatus,
  getMailConfig,
  getMemberByEmail,
  getMemberById,
  getNotifyConfig,
  getSettings,
  listAllMembers,
  queueKickRequest,
  revokeAdminSession,
  saveBookingsMap,
  saveMailConfig,
  saveMember,
  saveNotifyConfig,
  saveSettings,
  verifyAdminCredentials,
} from "@/lib/jkhub/store";
import { calculatePackagePrice, getBangkokParts, getDateStrOffset } from "@/lib/jkhub/time";
import { isSmtpConfigured, sendEmailSmtp } from "@/lib/jkhub/smtp";
import { notifyAdminNewSlipAll } from "@/lib/jkhub/notify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: Request,
  context: { params: Promise<{ action: string }> }
) {
  const { action } = await context.params;
  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    return NextResponse.json({ ok: false, message: "Admin only" }, { status: 401 });
  }

  if (action === "members") {
    const members = await listAllMembers();
    const list = members
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .map((u) => ({
        id: u.id,
        email: u.email,
        phone: u.phone,
        displayName: u.displayName,
        verified: Boolean(u.verified),
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        totalBookings: Number(u.totalBookings || 0),
        totalSpent: Number(u.totalSpent || 0),
        loyaltyHours: Math.max(0, Number(u.loyaltyHours || 0)),
        freeHours: Math.max(0, Number(u.freeHours || 0)),
      }));
    return NextResponse.json({ ok: true, members: list });
  }

  return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ action: string }> }
) {
  const { action } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  try {
    if (action === "login") {
      const username = String(body.username || body.name || "admin");
      const password = String(body.password || "");
      if (!verifyAdminCredentials(username, password)) {
        return NextResponse.json({ ok: false, message: "ชื่อผู้ใช้หรือรหัสผ่านแอดมินไม่ถูกต้อง" }, { status: 401 });
      }
      const token = await createAdminSession(username.trim());
      const member = await getAuthenticatedMember(req);
      const snap = await buildSnapshot({ token, username: username.trim(), createdAt: Date.now() }, member);
      const res = NextResponse.json({ ok: true, state: snap });
      res.headers.append("Set-Cookie", buildSessionCookie(ADMIN_COOKIE, token, 7 * 86400));
      return res;
    }

    if (action === "logout") {
      const cookies = parseCookieHeader(req.headers.get("cookie"));
      if (cookies[ADMIN_COOKIE]) await revokeAdminSession(cookies[ADMIN_COOKIE]);
      const member = await getAuthenticatedMember(req);
      const snap = await buildSnapshot(null, member);
      const res = NextResponse.json({ ok: true, state: snap });
      res.headers.append("Set-Cookie", buildClearCookie(ADMIN_COOKIE));
      return res;
    }

    // All remaining admin routes strictly require Admin session!
    const admin = await getAuthenticatedAdmin(req);
    if (!admin) {
      return NextResponse.json({ ok: false, error: "ADMIN_ONLY", message: "ต้องเข้าสู่ระบบแอดมินก่อน" }, { status: 401 });
    }
    const member = await getAuthenticatedMember(req);

    if (action === "approve") {
      const bookingId = String(body.bookingId || "");
      const bookings = await getBookingsMap();
      let approvedSlot: { memberId: string | null; amount: number } | null = null;
      let approvedHoursCount = 0;
      let shouldAwardLoyalty = false;

      for (const d of Object.keys(bookings)) {
        const dm = bookings[d];
        if (!dm) continue;
        for (const h of Object.keys(dm)) {
          const s = dm[h];
          if (s && s.bookingId === bookingId) {
            approvedHoursCount += 1;
            if (!approvedSlot && s.status !== "CONFIRMED") {
              approvedSlot = { memberId: s.memberId, amount: Number(s.amount || 0) };
            }
            if (!s.loyaltyAwarded && Number(s.amount || 0) > 0 && s.paymentMethod !== "FREE_CREDIT") {
              shouldAwardLoyalty = true;
            }
            s.status = "CONFIRMED";
            s.expiresAt = null;
            s.loyaltyAwarded = true;
          }
        }
      }
      await saveBookingsMap(bookings);

      if (approvedSlot && approvedSlot.memberId) {
        const u = await getMemberById(approvedSlot.memberId);
        if (u) {
          u.totalBookings = Number(u.totalBookings || 0) + 1;
          u.totalSpent = Number(u.totalSpent || 0) + approvedSlot.amount;
          if (shouldAwardLoyalty && approvedHoursCount > 0) {
            applyLoyaltyAward(u, approvedHoursCount);
          }
          await saveMember(u);
        }
      }
      return NextResponse.json({ ok: true, state: await buildSnapshot(admin, member) });
    }

    if (action === "reject") {
      const bookingId = String(body.bookingId || "");
      const bookings = await getBookingsMap();
      for (const d of Object.keys(bookings)) {
        const dm = bookings[d];
        if (!dm) continue;
        for (const h of Object.keys(dm)) {
          if (dm[h] && dm[h].bookingId === bookingId) delete dm[h];
        }
      }
      await saveBookingsMap(bookings);
      return NextResponse.json({ ok: true, state: await buildSnapshot(admin, member) });
    }

    if (action === "assign-slot") {
      const dateStr = String(body.date || getDateStrOffset(0));
      const hours = Array.isArray(body.hours)
        ? [...new Set(body.hours.map(Number).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))].sort((a, b) => a - b)
        : [];
      if (!hours.length) {
        return NextResponse.json({ ok: false, message: "กรุณาเลือกอย่างน้อย 1 ชั่วโมง" }, { status: 400 });
      }
      const [settings, catalog, bookings] = await Promise.all([
        getSettings(),
        getCatalog(),
        getBookingsMap(),
      ]);
      const memberEmail = String(body.memberEmail || body.email || "").trim().toLowerCase();
      const targetUser = memberEmail ? await getMemberByEmail(memberEmail) : null;
      const playerName = String(body.playerName || targetUser?.displayName || "ลูกค้า").slice(0, 48);
      const email = targetUser?.email || memberEmail;
      const contact = String(body.contact || targetUser?.phone || "").slice(0, 64);

      const pricing = calculatePackagePrice(hours.length, settings.pricePerHour);
      const totalAmount = body.amount != null ? Number(body.amount) : pricing.total;
      const bookingId = "bk_" + crypto.randomBytes(6).toString("hex");
      const now = Date.now();
      if (!bookings[dateStr]) bookings[dateStr] = {};
      for (const h of hours) {
        bookings[dateStr][String(h)] = {
          bookingId,
          memberId: targetUser ? targetUser.id : null,
          ticketId: "adm_" + crypto.randomBytes(8).toString("hex"),
          playerName,
          email,
          contact,
          date: dateStr,
          hour: h,
          status: "CONFIRMED",
          amount: totalAmount,
          hoursCount: hours.length,
          loyaltyAwarded: totalAmount > 0,
          hasSlip: false,
          slipDataUrl: null,
          gameTitle: catalog.defaultGameTitle || "GTA VI",
          reminder10mSent: false,
          createdAt: now,
          expiresAt: null,
          lastHeartbeat: now,
        };
      }
      await saveBookingsMap(bookings);

      if (targetUser) {
        targetUser.totalBookings = Number(targetUser.totalBookings || 0) + 1;
        targetUser.totalSpent = Number(targetUser.totalSpent || 0) + totalAmount;
        if (totalAmount > 0) applyLoyaltyAward(targetUser, hours.length);
        await saveMember(targetUser);
      }

      return NextResponse.json({ ok: true, bookingId, state: await buildSnapshot(admin, member) });
    }

    if (action === "clear-slot") {
      const dateStr = String(body.date || "");
      const hour = Number(body.hour);
      const bookings = await getBookingsMap();
      if (bookings[dateStr] && bookings[dateStr][String(hour)]) {
        delete bookings[dateStr][String(hour)];
        await saveBookingsMap(bookings);
      }
      return NextResponse.json({ ok: true, state: await buildSnapshot(admin, member) });
    }

    if (action === "force-kick") {
      await queueKickRequest({
        streamPassId: body.streamPassId ? String(body.streamPassId) : undefined,
        createdAt: Date.now(),
      });
      if (body.clearSlot) {
        const bkk = getBangkokParts();
        const bookings = await getBookingsMap();
        if (bookings[bkk.dateStr]?.[String(bkk.hour)]) {
          delete bookings[bkk.dateStr][String(bkk.hour)];
          await saveBookingsMap(bookings);
        }
      }
      return NextResponse.json({
        ok: true,
        message: "ส่งคำสั่งตัดการเชื่อมต่อไปยังเครื่องเกมแล้ว",
        state: await buildSnapshot(admin, member),
      });
    }

    if (action === "settings") {
      await saveSettings({
        shopName: typeof body.shopName === "string" ? body.shopName.slice(0, 60) : undefined,
        pricePerHour: body.pricePerHour != null ? Math.max(0, Number(body.pricePerHour)) : undefined,
        promptPayId: typeof body.promptPayId === "string" ? body.promptPayId.trim() : undefined,
        promptPayName: typeof body.promptPayName === "string" ? body.promptPayName.trim() : undefined,
        autoApprove: typeof body.autoApprove === "boolean" ? body.autoApprove : undefined,
        notice: typeof body.notice === "string" ? body.notice.slice(0, 260) : undefined,
      });
      return NextResponse.json({ ok: true, state: await buildSnapshot(admin, member) });
    }

    if (action === "mail-settings") {
      const cur = await getMailConfig();
      const next = await saveMailConfig({
        enabled: typeof body.enabled === "boolean" ? body.enabled : cur.enabled,
        smtpHost: typeof body.smtpHost === "string" && body.smtpHost.trim() ? body.smtpHost.trim() : cur.smtpHost,
        smtpPort: body.smtpPort != null ? Number(body.smtpPort) : cur.smtpPort,
        smtpUser: typeof body.smtpUser === "string" && body.smtpUser.trim() ? body.smtpUser.trim() : cur.smtpUser,
        smtpPass: typeof body.smtpPass === "string" && body.smtpPass.trim() ? body.smtpPass.replace(/\s+/g, "") : cur.smtpPass,
        fromName: typeof body.fromName === "string" && body.fromName.trim() ? body.fromName.trim() : cur.fromName,
        mockOtp: typeof body.mockOtp === "boolean" ? body.mockOtp : cur.mockOtp,
      });
      return NextResponse.json({
        ok: true,
        mailReady: isSmtpConfigured(next),
        state: await buildSnapshot(admin, member),
      });
    }

    if (action === "test-email") {
      const mailCfg = await getMailConfig();
      const to = String(body.to || mailCfg.smtpUser || "").trim();
      const r = await sendEmailSmtp({
        to,
        subject: "[JKHub Cloud] ทดสอบระบบอีเมล 24 ชม.",
        text: "ระบบส่งอีเมลบน Vercel Cloud 24/7 ทำงานปกติแล้วครับ!",
        html: "<h3>✅ ระบบส่งอีเมล JKHub Cloud 24/7 ทำงานปกติแล้ว!</h3>",
        config: mailCfg,
      });
      return NextResponse.json({ ok: r.sent, ...r });
    }

    if (action === "notify-settings") {
      const cur = await getNotifyConfig();
      await saveNotifyConfig({
        emailEnabled: typeof body.emailEnabled === "boolean" ? body.emailEnabled : cur.emailEnabled,
        adminEmail: typeof body.adminEmail === "string" ? body.adminEmail.trim() : cur.adminEmail,
        ntfyEnabled: typeof body.ntfyEnabled === "boolean" ? body.ntfyEnabled : cur.ntfyEnabled,
        ntfyServer: typeof body.ntfyServer === "string" && body.ntfyServer.trim() ? body.ntfyServer.trim().replace(/\/+$/, "") : cur.ntfyServer,
        ntfyTopic: typeof body.ntfyTopic === "string" ? body.ntfyTopic.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) : cur.ntfyTopic,
        telegramEnabled: typeof body.telegramEnabled === "boolean" ? body.telegramEnabled : cur.telegramEnabled,
        telegramBotToken: typeof body.telegramBotToken === "string" && body.telegramBotToken.trim() ? body.telegramBotToken.trim() : cur.telegramBotToken,
        telegramChatId: typeof body.telegramChatId === "string" ? body.telegramChatId.trim() : cur.telegramChatId,
        discordEnabled: typeof body.discordEnabled === "boolean" ? body.discordEnabled : cur.discordEnabled,
        discordWebhookUrl: typeof body.discordWebhookUrl === "string" && body.discordWebhookUrl.trim() ? body.discordWebhookUrl.trim() : cur.discordWebhookUrl,
      });
      return NextResponse.json({ ok: true, state: await buildSnapshot(admin, member) });
    }

    if (action === "test-notify") {
      const [curCfg, mailCfg, hostStatus, settings] = await Promise.all([
        getNotifyConfig(),
        getMailConfig(),
        getHostStatus(),
        getSettings(),
      ]);
      const channel = typeof body.channel === "string" ? body.channel : "all";
      const overrideCfg = {
        ...curCfg,
        emailEnabled: body.emailEnabled !== undefined ? Boolean(body.emailEnabled) : channel === "email" ? true : curCfg.emailEnabled,
        adminEmail: body.adminEmail !== undefined ? String(body.adminEmail).trim() : curCfg.adminEmail,
        ntfyEnabled: body.ntfyEnabled !== undefined ? Boolean(body.ntfyEnabled) : channel === "ntfy" ? true : curCfg.ntfyEnabled,
        ntfyTopic: body.ntfyTopic !== undefined ? String(body.ntfyTopic).trim() : curCfg.ntfyTopic,
        telegramEnabled: body.telegramEnabled !== undefined ? Boolean(body.telegramEnabled) : channel === "telegram" ? true : curCfg.telegramEnabled,
        telegramBotToken: typeof body.telegramBotToken === "string" && body.telegramBotToken.trim() ? body.telegramBotToken.trim() : curCfg.telegramBotToken,
        telegramChatId: body.telegramChatId !== undefined ? String(body.telegramChatId).trim() : curCfg.telegramChatId,
        discordEnabled: body.discordEnabled !== undefined ? Boolean(body.discordEnabled) : channel === "discord" ? true : curCfg.discordEnabled,
        discordWebhookUrl: typeof body.discordWebhookUrl === "string" && body.discordWebhookUrl.trim() ? body.discordWebhookUrl.trim() : curCfg.discordWebhookUrl,
      };
      const bkk = getBangkokParts();
      const summary = await notifyAdminNewSlipAll(
        {
          bookingId: "TEST-" + Date.now().toString(36).toUpperCase(),
          playerName: "ลูกค้าทดสอบ (Test Cloud 24/7)",
          email: "test@jkhub.duckdns.org",
          date: bkk.dateStr,
          hours: [bkk.hour],
          hoursCount: 1,
          amount: settings.pricePerHour || 39,
          hostOnline: hostStatus.online,
          shopName: settings.shopName,
        },
        overrideCfg,
        mailCfg,
        channel
      );
      return NextResponse.json({ ok: true, results: summary });
    }

    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION" }, { status: 404 });
  } catch (err) {
    console.error(`[JKHub Cloud] POST /admin/${action} error:`, err);
    return NextResponse.json({ ok: false, message: "เกิดข้อผิดพลาดในแผงแอดมิน" }, { status: 500 });
  }
}
