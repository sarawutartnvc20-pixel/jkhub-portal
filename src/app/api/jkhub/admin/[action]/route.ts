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
  deleteCoupon,
  getAuthenticatedAdmin,
  getAuthenticatedMember,
  getBookingsMap,
  getCatalog,
  getCoupon,
  getHostStatus,
  getMailConfig,
  getMemberByEmail,
  getMemberById,
  getNotifyConfig,
  getOhnPayConfig,
  getSettings,
  listAllMembers,
  listCoupons,
  normalizeCouponCode,
  queueKickRequest,
  recordMemberHistory,
  revokeAdminSession,
  saveBookingsMap,
  saveCoupon,
  saveMailConfig,
  saveMember,
  saveNotifyConfig,
  saveOhnPayConfig,
  saveSettings,
  updateMemberHistoryStatus,
  verifyAdminCredentials,
} from "@/lib/jkhub/store";
import { calculatePackagePrice, getBangkokParts, getDateStrOffset } from "@/lib/jkhub/time";
import { isSmtpConfigured, sendEmailSmtp } from "@/lib/jkhub/smtp";
import {
  inferOhnPayModeFromKey,
  isOhnPayConfigured,
  listOhnPayOptions,
  normalizeOhnPayMethods,
  OhnPayApiError,
  resolveOhnPayMode,
} from "@/lib/jkhub/ohnpay";
import { notifyAdminNewSlipAll, sendCustomerBookingStatusEmail } from "@/lib/jkhub/notify";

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

  if (action === "coupons") {
    const coupons = await listCoupons();
    return NextResponse.json({ ok: true, coupons }, { headers: { "Cache-Control": "no-store" } });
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
      const [bookings, settings, hostStatus, mailCfg] = await Promise.all([
        getBookingsMap(),
        getSettings(),
        getHostStatus(),
        getMailConfig(),
      ]);
      let approvedSlot: {
        memberId: string | null;
        email: string;
        playerName: string;
        date: string;
        amount: number;
        discountAmount?: number;
        couponCode?: string | null;
      } | null = null;
      const approvedHours: number[] = [];
      let shouldAwardLoyalty = false;

      for (const d of Object.keys(bookings)) {
        const dm = bookings[d];
        if (!dm) continue;
        for (const h of Object.keys(dm)) {
          const s = dm[h];
          if (s && s.bookingId === bookingId) {
            approvedHours.push(s.hour);
            if (!approvedSlot && s.status !== "CONFIRMED") {
              approvedSlot = {
                memberId: s.memberId,
                email: s.email,
                playerName: s.playerName,
                date: s.date,
                amount: Number(s.amount || 0),
                discountAmount: Number(s.discountAmount || 0),
                couponCode: s.couponCode || null,
              };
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

      let customerEmailSent = false;
      if (approvedSlot) {
        if (approvedSlot.memberId) {
          const u = await getMemberById(approvedSlot.memberId);
          if (u) {
            u.totalBookings = Number(u.totalBookings || 0) + 1;
            u.totalSpent = Number(u.totalSpent || 0) + approvedSlot.amount;
            if (shouldAwardLoyalty && approvedHours.length > 0) {
              applyLoyaltyAward(u, approvedHours.length);
            }
            await saveMember(u);
          }
          await updateMemberHistoryStatus(approvedSlot.memberId, bookingId, "CONFIRMED");
        }
        if (approvedSlot.email) {
          const mailRes = await sendCustomerBookingStatusEmail({
            toEmail: approvedSlot.email,
            displayName: approvedSlot.playerName,
            bookingId,
            date: approvedSlot.date,
            hours: approvedHours.sort((a, b) => a - b),
            amount: approvedSlot.amount,
            discountAmount: approvedSlot.discountAmount,
            couponCode: approvedSlot.couponCode,
            status: "APPROVED",
            hostOnline: hostStatus.online,
            shopName: settings.shopName,
            mailCfg,
          }).catch(() => ({ sent: false }));
          customerEmailSent = Boolean(mailRes?.sent);
        }
      }
      return NextResponse.json({
        ok: true,
        customerEmailSent,
        state: await buildSnapshot(admin, member),
      });
    }

    if (action === "reject") {
      const bookingId = String(body.bookingId || "");
      const [bookings, settings, mailCfg] = await Promise.all([
        getBookingsMap(),
        getSettings(),
        getMailConfig(),
      ]);
      let rejectedInfo: {
        memberId: string | null;
        email: string;
        playerName: string;
        date: string;
        amount: number;
      } | null = null;
      const rejectedHours: number[] = [];

      for (const d of Object.keys(bookings)) {
        const dm = bookings[d];
        if (!dm) continue;
        for (const h of Object.keys(dm)) {
          const s = dm[h];
          if (s && s.bookingId === bookingId) {
            rejectedHours.push(s.hour);
            if (!rejectedInfo) {
              rejectedInfo = {
                memberId: s.memberId,
                email: s.email,
                playerName: s.playerName,
                date: s.date,
                amount: Number(s.amount || 0),
              };
            }
            delete dm[h];
          }
        }
      }
      await saveBookingsMap(bookings);

      if (rejectedInfo) {
        if (rejectedInfo.memberId) {
          await updateMemberHistoryStatus(rejectedInfo.memberId, bookingId, "REJECTED");
        }
        if (rejectedInfo.email) {
          await sendCustomerBookingStatusEmail({
            toEmail: rejectedInfo.email,
            displayName: rejectedInfo.playerName,
            bookingId,
            date: rejectedInfo.date,
            hours: rejectedHours.sort((a, b) => a - b),
            amount: rejectedInfo.amount,
            status: "REJECTED",
            shopName: settings.shopName,
            mailCfg,
          }).catch(() => {});
        }
      }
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
        await recordMemberHistory(targetUser.id, {
          bookingId,
          date: dateStr,
          hours,
          hoursCount: hours.length,
          amount: totalAmount,
          paymentMethod: "ADMIN_ASSIGN",
          gameTitle: catalog.defaultGameTitle || "GTA VI",
          status: "CONFIRMED",
          createdAt: now,
          updatedAt: now,
        });
      }

      if (email) {
        const [hostStatus, mailCfg] = await Promise.all([getHostStatus(), getMailConfig()]);
        await sendCustomerBookingStatusEmail({
          toEmail: email,
          displayName: playerName,
          bookingId,
          date: dateStr,
          hours,
          amount: totalAmount,
          status: "ASSIGNED",
          hostOnline: hostStatus.online,
          shopName: settings.shopName,
          mailCfg,
        }).catch(() => {});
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

    if (action === "ohnpay-settings") {
      const cur = await getOhnPayConfig();
      const rawMethods = Array.isArray(body.paymentMethods)
        ? body.paymentMethods.map((m) => String(m).trim().toUpperCase()).filter(Boolean)
        : cur.paymentMethods;
      const requestedMode: "live" | "test" =
        body.mode === "test" ? "test" : body.mode === "live" ? "live" : cur.mode;
      const rawApiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      const rawSecretKey = typeof body.secretKey === "string" ? body.secretKey.trim() : "";
      const rawWebhookSecret = typeof body.webhookSecret === "string" ? body.webhookSecret.trim() : "";
      const nextEnabled = typeof body.enabled === "boolean" ? body.enabled : cur.enabled;
      const nextApiKey = rawApiKey ? rawApiKey : body.clearApiKey === true ? "" : cur.apiKey;
      const nextSecretKey = rawSecretKey ? rawSecretKey : cur.secretKey;
      const nextWebhookSecret = rawWebhookSecret ? rawWebhookSecret : cur.webhookSecret;

      const inferredMode = inferOhnPayModeFromKey(nextApiKey);
      const effectiveMode = resolveOhnPayMode(nextApiKey, requestedMode);

      if (nextEnabled) {
        if (!nextApiKey || !nextSecretKey) {
          return NextResponse.json(
            { ok: false, message: "กรุณากรอก API Key และ Secret Key ของ OhnPay ให้ครบก่อนเปิดใช้งาน" },
            { status: 400 }
          );
        }
        if (inferredMode && inferredMode !== requestedMode) {
          const msg =
            inferredMode === "live"
              ? "API Key ขึ้นต้นด้วย live_ (เงินจริง) ไม่ตรงกับโหมด Sandbox — กรุณาเปลี่ยนโหมดเป็น Live ให้ตรงกัน"
              : "API Key ขึ้นต้นด้วย test_ (Sandbox) ไม่ตรงกับโหมด Live — กรุณาวาง API Key และ Secret Key ของโหมด Live ให้ครบ";
          return NextResponse.json({ ok: false, message: msg }, { status: 400 });
        }
        const keyOrModeChanged =
          (Boolean(cur.apiKey) && nextApiKey !== cur.apiKey) || effectiveMode !== cur.mode;
        if (keyOrModeChanged && !rawSecretKey) {
          return NextResponse.json(
            {
              ok: false,
              message:
                "คุณเปลี่ยน API Key หรือโหมดใหม่ กรุณาวาง Secret Key ตัวใหม่ให้ตรงคู่ด้วย (ห้ามเว้นว่าง)",
            },
            { status: 400 }
          );
        }
      }

      let finalMethods = normalizeOhnPayMethods(rawMethods);
      let availablePayOptions: string[] = [];
      let acceptingOrders: boolean | undefined;
      let warning: string | null = null;

      if (nextEnabled && nextApiKey && nextSecretKey) {
        try {
          const opts = await listOhnPayOptions({
            enabled: true,
            mode: effectiveMode,
            apiKey: nextApiKey,
            secretKey: nextSecretKey,
            webhookSecret: nextWebhookSecret,
            paymentMethods: finalMethods,
          });
          acceptingOrders = opts.acceptingOrders;
          availablePayOptions = (opts.payOptions || []).map((p) => String(p.option || "").toUpperCase()).filter(Boolean);
          if (opts.payOptions && opts.payOptions.length > 0) {
            const safeMethods = normalizeOhnPayMethods(finalMethods, opts.payOptions);
            const removed = finalMethods.filter((m) => !safeMethods.includes(m));
            if (removed.length > 0) {
              warning = `ตัดช่องทางที่ยังไม่ได้เปิดใน OhnPay ออกอัตโนมัติ (${removed.join(", ")}) → ใช้: ${safeMethods.join(", ")}`;
            }
            finalMethods = safeMethods;
          }
          if (opts.acceptingOrders === false) {
            warning = (warning ? `${warning} · ` : "") + "⚠️ ร้านใน OhnPay Dashboard ปิดรับออเดอร์อยู่ กรุณากดเปิดร้านใน OhnPay";
          }
        } catch (err) {
          const msg =
            err instanceof OhnPayApiError && err.code === "INVALID_SIGNATURE"
              ? `เชื่อมต่อ OhnPay (${effectiveMode.toUpperCase()}) ไม่สำเร็จ (INVALID_SIGNATURE): API Key และ Secret Key ไม่ตรงคู่กัน — กรุณาก๊อปใหม่ทั้งคู่จากโหมด ${effectiveMode === "live" ? "Live" : "Sandbox"} ใน merchant.ohnpay.com (อย่าวางสลับกับ Webhook Secret)`
              : err instanceof OhnPayApiError
              ? `ตรวจสอบกับ OhnPay ไม่ผ่าน (${err.code}): ${err.message}`
              : String((err as Error)?.message || "เชื่อมต่อ OhnPay ไม่สำเร็จ");
          return NextResponse.json({ ok: false, message: msg }, { status: 400 });
        }
      }

      const next = await saveOhnPayConfig({
        enabled: nextEnabled,
        mode: effectiveMode,
        apiKey: nextApiKey,
        secretKey: nextSecretKey,
        webhookSecret: nextWebhookSecret,
        paymentMethods: finalMethods.length > 0 ? finalMethods : ["SLIP"],
      });
      return NextResponse.json({
        ok: true,
        ohnpayReady: isOhnPayConfigured(next),
        mode: next.mode,
        paymentMethods: next.paymentMethods,
        availablePayOptions,
        acceptingOrders,
        warning,
        state: await buildSnapshot(admin, member),
      });
    }

    if (action === "test-ohnpay") {
      const cur = await getOhnPayConfig();
      const rawApiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      const rawSecretKey = typeof body.secretKey === "string" ? body.secretKey.trim() : "";
      const requestedMode: "live" | "test" =
        body.mode === "test" ? "test" : body.mode === "live" ? "live" : cur.mode;
      const apiKey = rawApiKey || cur.apiKey;
      const secretKey = rawSecretKey || cur.secretKey;
      const inferredMode = inferOhnPayModeFromKey(apiKey);
      if (inferredMode && inferredMode !== requestedMode) {
        const msg =
          inferredMode === "live"
            ? "API Key ขึ้นต้นด้วย live_ (เงินจริง) ไม่ตรงกับโหมด Sandbox — กรุณาเปลี่ยนโหมดเป็น Live"
            : "API Key ขึ้นต้นด้วย test_ (Sandbox) ไม่ตรงกับโหมด Live — กรุณาวาง API Key + Secret Key ของโหมด Live";
        return NextResponse.json({ ok: false, message: msg }, { status: 400 });
      }
      if (((Boolean(cur.apiKey) && apiKey !== cur.apiKey) || requestedMode !== cur.mode) && !rawSecretKey) {
        return NextResponse.json(
          { ok: false, message: "คุณเปลี่ยน API Key หรือโหมดใหม่ กรุณาวาง Secret Key ตัวใหม่ให้ตรงคู่ด้วยก่อนทดสอบ" },
          { status: 400 }
        );
      }
      const testCfg = {
        enabled: true,
        mode: resolveOhnPayMode(apiKey, requestedMode),
        apiKey,
        secretKey,
        webhookSecret: cur.webhookSecret,
        paymentMethods: cur.paymentMethods,
      };
      if (!testCfg.apiKey || !testCfg.secretKey) {
        return NextResponse.json(
          { ok: false, message: "กรุณากรอก API Key และ Secret Key ของ OhnPay ก่อนทดสอบ" },
          { status: 400 }
        );
      }
      try {
        const opts = await listOhnPayOptions(testCfg);
        return NextResponse.json({
          ok: true,
          mode: testCfg.mode,
          acceptingOrders: opts.acceptingOrders,
          limits: opts.limits,
          payOptions: (opts.payOptions || []).map((p) => p.option),
        });
      } catch (err) {
        const msg =
          err instanceof OhnPayApiError && err.code === "INVALID_SIGNATURE"
            ? `INVALID_SIGNATURE: API Key และ Secret Key ไม่ตรงคู่กันในโหมด ${testCfg.mode.toUpperCase()} — กรุณาก๊อปใหม่ทั้งคู่จาก merchant.ohnpay.com (ระวังอย่าวางสลับกับ Webhook Secret)`
            : err instanceof OhnPayApiError
            ? `${err.code}: ${err.message}`
            : String((err as Error)?.message || "เชื่อมต่อ OhnPay ไม่สำเร็จ");
        return NextResponse.json({ ok: false, message: msg }, { status: 400 });
      }
    }

    if (action === "coupon-save") {
      const code = normalizeCouponCode(body.code);
      if (!code || code.length < 2) {
        return NextResponse.json({ ok: false, message: "กรุณากรอกรหัสโค้ด (A-Z, 0-9 อย่างน้อย 2 ตัว)" }, { status: 400 });
      }
      const discountType = body.discountType === "PERCENT" ? "PERCENT" : "FIXED";
      const discountValue = Math.max(1, Number(body.discountValue || 0));
      if (discountType === "PERCENT" && discountValue > 100) {
        return NextResponse.json({ ok: false, message: "ส่วนลดเปอร์เซ็นต์ต้องไม่เกิน 100%" }, { status: 400 });
      }
      const existing = await getCoupon(code);
      const expiresRaw = body.expiresAt ? String(body.expiresAt).trim() : "";
      let expiresAt: number | null = null;
      if (expiresRaw) {
        const parsed = /^\d{4}-\d{2}-\d{2}$/.test(expiresRaw)
          ? Date.parse(`${expiresRaw}T23:59:59+07:00`)
          : Number(expiresRaw);
        if (Number.isFinite(parsed) && parsed > 0) expiresAt = parsed;
      }

      await saveCoupon({
        code,
        discountType,
        discountValue,
        maxDiscount: Math.max(0, Math.round(Number(body.maxDiscount || 0))),
        minSpend: Math.max(0, Math.round(Number(body.minSpend || 0))),
        minHours: Math.max(0, Math.floor(Number(body.minHours || 0))),
        maxHours: Math.max(0, Math.floor(Number(body.maxHours || 0))),
        maxHoursPerMember: Math.max(0, Math.floor(Number(body.maxHoursPerMember || 0))),
        usageLimit: Math.max(0, Math.floor(Number(body.usageLimit || 0))),
        usedCount: existing ? Number(existing.usedCount || 0) : 0,
        perMemberLimit: Math.max(0, Math.floor(Number(body.perMemberLimit || 0))),
        firstTimeOnly: Boolean(body.firstTimeOnly),
        active: body.active !== undefined ? Boolean(body.active) : true,
        expiresAt,
        note: String(body.note || "").slice(0, 120),
        createdAt: existing ? existing.createdAt : Date.now(),
        usedBy: existing && existing.usedBy ? existing.usedBy : {},
        usedHoursBy: existing && existing.usedHoursBy ? existing.usedHoursBy : {},
      });
      return NextResponse.json({ ok: true, coupons: await listCoupons() });
    }

    if (action === "coupon-toggle") {
      const code = normalizeCouponCode(body.code);
      const c = await getCoupon(code);
      if (!c) return NextResponse.json({ ok: false, message: "ไม่พบโค้ดส่วนลด" }, { status: 404 });
      c.active = typeof body.active === "boolean" ? body.active : !c.active;
      await saveCoupon(c);
      return NextResponse.json({ ok: true, coupons: await listCoupons() });
    }

    if (action === "coupon-delete") {
      const code = normalizeCouponCode(body.code);
      if (!code) return NextResponse.json({ ok: false, message: "missing code" }, { status: 400 });
      await deleteCoupon(code);
      return NextResponse.json({ ok: true, coupons: await listCoupons() });
    }

    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION" }, { status: 404 });
  } catch (err) {
    console.error(`[JKHub Cloud] POST /admin/${action} error:`, err);
    return NextResponse.json({ ok: false, message: "เกิดข้อผิดพลาดในแผงแอดมิน" }, { status: 500 });
  }
}
