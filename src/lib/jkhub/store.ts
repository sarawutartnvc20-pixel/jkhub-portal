import crypto from "crypto";
import { getJkRedis, RK } from "./redis";
import { ADMIN_COOKIE, MEMBER_COOKIE, parseCookieHeader, safeEqual } from "./crypto";
import { getBangkokParts, getDateStrOffset, slotEndEpochMs, slotStartEpochMs } from "./time";
import { isSmtpConfigured } from "./smtp";
import { isOhnPayConfigured, resolveOhnPayMode, retrieveOhnPayOrder } from "./ohnpay";
import {
  notifyAdminNewSlipAll,
  sendAdminUpcomingReminderAll,
  sendCustomerBookingStatusEmail,
  sendCustomerReminder10mEmail,
} from "./notify";
import type {
  ActiveStreamItem,
  AdminSession,
  BookingSlot,
  CouponRecord,
  CouponValidationResult,
  GameCatalog,
  HostStatus,
  KickRequest,
  MailConfig,
  MemberHistoryEntry,
  MemberUser,
  NotifyConfig,
  OhnPayConfig,
  OtpChallenge,
  PendingBookingSummary,
  ShopSettings,
} from "./types";

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: "JKHub Cloud Gaming",
  pricePerHour: 39,
  promptPayId: "0986566313",
  promptPayName: "JKHub",
  autoApprove: false,
  pendingTimeoutMinutes: 10,
  notice:
    "เลือกชั่วโมงที่ว่าง (สีเขียว) ด้านล่าง เพื่อจองคิวและสแกน PromptPay ล่วงหน้าได้ 24 ชม.",
};

export const DEFAULT_CATALOG: GameCatalog = {
  hosts: [{ hostId: 692561946, name: "DESKTOP-DMI090C" }],
  games: [
    {
      hostId: 692561946,
      appId: 286831291,
      title: "GTA VI",
      hostName: "DESKTOP-DMI090C",
    },
  ],
  defaultHostId: 692561946,
  defaultAppId: 286831291,
  defaultGameTitle: "GTA VI",
};

const HOST_ONLINE_TTL_MS = 65_000;
const MEMBER_SESSION_TTL_SEC = 30 * 86400;
const ADMIN_SESSION_TTL_SEC = 7 * 86400;
const SLIP_TTL_SEC = 7 * 86400;

function requireRedis() {
  const r = getJkRedis();
  if (!r) throw new Error("UPSTASH_REDIS_NOT_CONFIGURED");
  return r;
}

export async function getSettings(): Promise<ShopSettings> {
  const r = requireRedis();
  const saved = await r.get<Partial<ShopSettings>>(RK.settings);
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

export async function saveSettings(next: Partial<ShopSettings>): Promise<ShopSettings> {
  const r = requireRedis();
  const cur = await getSettings();
  const merged: ShopSettings = { ...cur, ...next };
  await r.set(RK.settings, merged);
  return merged;
}

export async function getCatalog(): Promise<GameCatalog> {
  const r = requireRedis();
  const saved = await r.get<GameCatalog>(RK.catalog);
  return saved && saved.games ? saved : { ...DEFAULT_CATALOG };
}

export async function saveCatalog(cat: GameCatalog): Promise<void> {
  const r = requireRedis();
  await r.set(RK.catalog, cat);
}

export async function getHostStatus(): Promise<HostStatus> {
  const r = requireRedis();
  const raw = await r.get<HostStatus>(RK.hostStatus);
  if (!raw) {
    return {
      online: false,
      lastSeen: 0,
      hostUrl: process.env.NEXT_PUBLIC_STREAM_URL || "https://play-jkhub.duckdns.org",
      activeStreams: [],
    };
  }
  const online = Date.now() - Number(raw.lastSeen || 0) < HOST_ONLINE_TTL_MS;
  return {
    online,
    lastSeen: Number(raw.lastSeen || 0),
    hostUrl: String(raw.hostUrl || process.env.NEXT_PUBLIC_STREAM_URL || "https://play-jkhub.duckdns.org").replace(/\/+$/, ""),
    activeStreams: online && Array.isArray(raw.activeStreams) ? raw.activeStreams : [],
  };
}

export async function saveHostHeartbeat(input: {
  catalog?: GameCatalog;
  activeStreams?: ActiveStreamItem[];
  hostUrl?: string;
}): Promise<HostStatus> {
  const r = requireRedis();
  const status: HostStatus = {
    online: true,
    lastSeen: Date.now(),
    hostUrl: String(input.hostUrl || process.env.NEXT_PUBLIC_STREAM_URL || "https://play-jkhub.duckdns.org").replace(/\/+$/, ""),
    activeStreams: Array.isArray(input.activeStreams) ? input.activeStreams : [],
  };
  await r.set(RK.hostStatus, status);
  if (input.catalog && Array.isArray(input.catalog.games) && input.catalog.games.length > 0) {
    await saveCatalog(input.catalog);
  }
  return status;
}

export async function queueKickRequest(req: KickRequest): Promise<void> {
  const r = requireRedis();
  await r.rpush(RK.kickQueue, JSON.stringify(req));
}

export async function drainKickRequests(): Promise<KickRequest[]> {
  const r = requireRedis();
  const out: KickRequest[] = [];
  for (let i = 0; i < 20; i++) {
    const item = await r.lpop<string | KickRequest>(RK.kickQueue);
    if (!item) break;
    if (typeof item === "string") {
      try {
        out.push(JSON.parse(item) as KickRequest);
      } catch {
        // ignore
      }
    } else {
      out.push(item);
    }
  }
  return out;
}

export async function getMailConfig(): Promise<MailConfig> {
  const r = requireRedis();
  const saved = await r.get<Partial<MailConfig>>(RK.mailConfig);
  const envUser = (process.env.SMTP_USER || "").trim();
  const envPass = (process.env.SMTP_PASS || "").trim();
  return {
    enabled: saved?.enabled ?? Boolean(envUser && envPass),
    smtpHost: saved?.smtpHost || process.env.SMTP_HOST || "smtp.gmail.com",
    smtpPort: Number(saved?.smtpPort || process.env.SMTP_PORT || 465),
    smtpUser: saved?.smtpUser || envUser,
    smtpPass: saved?.smtpPass || envPass,
    fromName: saved?.fromName || process.env.SMTP_FROM_NAME || "JKHub Cloud Gaming",
    mockOtp: saved?.mockOtp ?? false,
  };
}

export async function saveMailConfig(next: Partial<MailConfig>): Promise<MailConfig> {
  const r = requireRedis();
  const cur = await getMailConfig();
  const merged: MailConfig = { ...cur, ...next };
  await r.set(RK.mailConfig, merged);
  return merged;
}

export async function getNotifyConfig(): Promise<NotifyConfig> {
  const r = requireRedis();
  const saved = await r.get<Partial<NotifyConfig>>(RK.notifyConfig);
  const envTopic = (process.env.NTFY_TOPIC || "").trim();
  return {
    emailEnabled: saved?.emailEnabled ?? true,
    adminEmail: saved?.adminEmail || "",
    ntfyEnabled: saved?.ntfyEnabled ?? Boolean(envTopic),
    ntfyServer: saved?.ntfyServer || "https://ntfy.sh",
    ntfyTopic: saved?.ntfyTopic || envTopic,
    telegramEnabled: saved?.telegramEnabled ?? false,
    telegramBotToken: saved?.telegramBotToken || "",
    telegramChatId: saved?.telegramChatId || "",
    discordEnabled: saved?.discordEnabled ?? false,
    discordWebhookUrl: saved?.discordWebhookUrl || "",
  };
}

export async function saveNotifyConfig(next: Partial<NotifyConfig>): Promise<NotifyConfig> {
  const r = requireRedis();
  const cur = await getNotifyConfig();
  const merged: NotifyConfig = { ...cur, ...next };
  await r.set(RK.notifyConfig, merged);
  return merged;
}

export async function getOhnPayConfig(): Promise<OhnPayConfig> {
  const r = requireRedis();
  const saved = await r.get<Partial<OhnPayConfig>>(RK.ohnpayConfig);
  const apiKey = String(saved?.apiKey || "").trim();
  const savedMode = saved?.mode === "test" ? "test" : "live";
  const mode = resolveOhnPayMode(apiKey, savedMode);
  const methods = Array.isArray(saved?.paymentMethods)
    ? saved.paymentMethods.map((m) => String(m).trim().toUpperCase()).filter(Boolean)
    : ["SLIP"];
  return {
    enabled: Boolean(saved?.enabled),
    mode,
    apiKey,
    secretKey: String(saved?.secretKey || "").trim(),
    webhookSecret: String(saved?.webhookSecret || "").trim(),
    paymentMethods: methods.length > 0 ? methods : ["SLIP"],
  };
}

export async function saveOhnPayConfig(next: Partial<OhnPayConfig>): Promise<OhnPayConfig> {
  const r = requireRedis();
  const cur = await getOhnPayConfig();
  const merged: OhnPayConfig = { ...cur, ...next };
  await r.set(RK.ohnpayConfig, merged);
  return merged;
}

export async function linkOhnPayOrder(transactionId: string, bookingId: string): Promise<void> {
  const r = requireRedis();
  const ttl = 14 * 86400;
  await Promise.all([
    r.set(RK.ohnpayOrder(transactionId), bookingId, { ex: ttl }),
    r.set(RK.ohnpayBooking(bookingId), transactionId, { ex: ttl }),
  ]);
}

export async function getBookingIdByOhnPayTxn(transactionId: string): Promise<string | null> {
  const r = requireRedis();
  const v = await r.get<string>(RK.ohnpayOrder(transactionId));
  return v ? String(v) : null;
}

export async function getOhnPayTxnByBookingId(bookingId: string): Promise<string | null> {
  const r = requireRedis();
  const v = await r.get<string>(RK.ohnpayBooking(bookingId));
  return v ? String(v) : null;
}

export async function markOhnPayEventProcessed(eventId: string): Promise<boolean> {
  const r = requireRedis();
  // NX ensures each webhook eventId is processed at most once
  const res = await r.set(RK.ohnpayEvent(eventId), "1", { nx: true, ex: 7 * 86400 });
  return res === "OK";
}

export async function syncOhnPayBookingStatus(params: {
  transactionId?: string | null;
  bookingId?: string | null;
}): Promise<{
  ok: boolean;
  bookingId: string | null;
  transactionId: string | null;
  ohnpayStatus: string | null;
  bookingStatus: string | null;
  transitioned: boolean;
  paid: boolean;
  reason?: string;
}> {
  const ohnpayCfg = await getOhnPayConfig();
  if (!isOhnPayConfigured(ohnpayCfg)) {
    return {
      ok: false,
      bookingId: params.bookingId || null,
      transactionId: params.transactionId || null,
      ohnpayStatus: null,
      bookingStatus: null,
      transitioned: false,
      paid: false,
      reason: "OHNPAY_NOT_CONFIGURED",
    };
  }

  let txnId = params.transactionId ? String(params.transactionId).trim() : "";
  let bookingId = params.bookingId ? String(params.bookingId).trim() : "";

  if (!txnId && bookingId) {
    txnId = (await getOhnPayTxnByBookingId(bookingId)) || "";
  }
  if (!bookingId && txnId) {
    bookingId = (await getBookingIdByOhnPayTxn(txnId)) || "";
  }
  if (!txnId) {
    return {
      ok: false,
      bookingId: bookingId || null,
      transactionId: null,
      ohnpayStatus: null,
      bookingStatus: null,
      transitioned: false,
      paid: false,
      reason: "TRANSACTION_NOT_FOUND",
    };
  }

  // Prevent race condition if webhook and browser return hit at the exact same millisecond
  const r = requireRedis();
  const lockKey = `jkhub:v2:op_lock:${bookingId || txnId}`;
  const locked = await r.set(lockKey, "1", { nx: true, ex: 15 });
  if (locked !== "OK") {
    return {
      ok: true,
      bookingId: bookingId || null,
      transactionId: txnId,
      ohnpayStatus: "VERIFYING",
      bookingStatus: "PENDING",
      transitioned: false,
      paid: false,
    };
  }

  try {
    // Always verify directly with OhnPay's server before trusting any status!
    const order = await retrieveOhnPayOrder(ohnpayCfg, txnId);
  if (!bookingId && order.orderId) {
    bookingId = String(order.orderId).trim();
  }

  const [bookings, settings, hostStatus, mailCfg, notifyCfg] = await Promise.all([
    getBookingsMap(),
    getSettings(),
    getHostStatus(),
    getMailConfig(),
    getNotifyConfig(),
  ]);

  let targetSlots: BookingSlot[] = [];
  for (const d of Object.keys(bookings)) {
    const dm = bookings[d];
    if (!dm) continue;
    for (const h of Object.keys(dm)) {
      const s = dm[h];
      if (s && s.bookingId === bookingId) {
        targetSlots.push(s);
      }
    }
  }

  if (targetSlots.length === 0) {
    return {
      ok: true,
      bookingId: bookingId || null,
      transactionId: txnId,
      ohnpayStatus: order.status,
      bookingStatus: order.status === "PAID" ? "CONFIRMED" : order.status === "CANCELLED" || order.status === "EXPIRED" ? "CANCELLED" : null,
      transitioned: false,
      paid: order.status === "PAID",
    };
  }

  const first = targetSlots[0];
  const expectedAmt = Number(first.amount || 0);
  const orderTotal = Number(order.totalAmount || order.amount || 0);
  const amountMatches = Math.abs(orderTotal - expectedAmt) < 0.05;
  const hours = targetSlots.map((s) => s.hour).sort((a, b) => a - b);

  // If already CONFIRMED / PLAYING, just keep metadata fresh and return
  if (first.status !== "PENDING") {
    return {
      ok: true,
      bookingId,
      transactionId: txnId,
      ohnpayStatus: order.status,
      bookingStatus: first.status,
      transitioned: false,
      paid: first.status === "CONFIRMED" || first.status === "PLAYING" || order.status === "PAID",
    };
  }

  const payment = order.payment || null;
  let dirty = false;
  let transitioned = false;

  if (order.status === "PAID" && amountMatches) {
    const shouldAwardLoyalty = !first.loyaltyAwarded && expectedAmt > 0 && first.paymentMethod !== "FREE_CREDIT";
    for (const s of targetSlots) {
      s.status = "CONFIRMED";
      s.expiresAt = null;
      s.loyaltyAwarded = true;
      s.ohnpayStatus = "PAID";
      s.ohnpayTransactionId = txnId;
      s.ohnpayReference = payment?.reference || null;
      s.ohnpaySenderName = payment?.senderName || null;
      s.ohnpayPaidAmount = payment?.paidAmount || order.totalAmount || null;
    }
    dirty = true;
    transitioned = true;
    await saveBookingsMap(bookings);

    if (first.memberId) {
      const u = await getMemberById(first.memberId);
      if (u) {
        u.totalBookings = Number(u.totalBookings || 0) + 1;
        u.totalSpent = Number(u.totalSpent || 0) + expectedAmt;
        if (shouldAwardLoyalty && hours.length > 0) {
          applyLoyaltyAward(u, hours.length);
        }
        await saveMember(u);
      }
      await updateMemberHistoryStatus(first.memberId, bookingId, "CONFIRMED");
    }

    if (first.email) {
      await sendCustomerBookingStatusEmail({
        toEmail: first.email,
        displayName: first.playerName,
        bookingId,
        date: first.date,
        hours,
        amount: expectedAmt,
        discountAmount: Number(first.discountAmount || 0),
        couponCode: first.couponCode || null,
        status: "APPROVED",
        hostOnline: hostStatus.online,
        shopName: settings.shopName,
        mailCfg,
      }).catch(() => {});
    }

    return {
      ok: true,
      bookingId,
      transactionId: txnId,
      ohnpayStatus: "PAID",
      bookingStatus: "CONFIRMED",
      transitioned,
      paid: true,
    };
  }

  if (order.status === "REVIEW" || (order.status === "PAID" && !amountMatches)) {
    const prevOpStatus = first.ohnpayStatus;
    for (const s of targetSlots) {
      s.ohnpayStatus = "REVIEW";
      s.ohnpayTransactionId = txnId;
      s.ohnpayReference = payment?.reference || null;
      s.ohnpaySenderName = payment?.senderName || null;
      s.ohnpayPaidAmount = payment?.paidAmount || order.totalAmount || null;
      // Keep slot held so admin can review in OhnPay Dashboard or reject manually
      s.expiresAt = null;
    }
    dirty = true;
    if (dirty) await saveBookingsMap(bookings);

    if (prevOpStatus !== "REVIEW") {
      await notifyAdminNewSlipAll(
        {
          bookingId,
          playerName: `${first.playerName} (OhnPay ยอดไม่ตรง: โอน ฿${payment?.paidAmount || order.totalAmount} / ต้องชำระ ฿${expectedAmt})`,
          email: first.email,
          date: first.date,
          hours,
          hoursCount: hours.length,
          amount: expectedAmt,
          hostOnline: hostStatus.online,
          shopName: settings.shopName,
        },
        notifyCfg,
        mailCfg
      ).catch(() => {});
    }

    return {
      ok: true,
      bookingId,
      transactionId: txnId,
      ohnpayStatus: "REVIEW",
      bookingStatus: "PENDING",
      transitioned: prevOpStatus !== "REVIEW",
      paid: false,
    };
  }

  if (order.status === "EXPIRED" || order.status === "CANCELLED") {
    for (const d of Object.keys(bookings)) {
      const dm = bookings[d];
      if (!dm) continue;
      for (const h of Object.keys(dm)) {
        if (dm[h]?.bookingId === bookingId && dm[h]?.status === "PENDING") {
          delete dm[h];
          dirty = true;
        }
      }
    }
    if (dirty) {
      await saveBookingsMap(bookings);
      transitioned = true;
    }
    if (first.memberId) {
      await updateMemberHistoryStatus(first.memberId, bookingId, "CANCELLED");
    }
    return {
      ok: true,
      bookingId,
      transactionId: txnId,
      ohnpayStatus: order.status,
      bookingStatus: "CANCELLED",
      transitioned,
      paid: false,
    };
  }

  // Still PENDING or VERIFYING
  if (first.ohnpayStatus !== order.status) {
    for (const s of targetSlots) {
      s.ohnpayStatus = order.status;
    }
    await saveBookingsMap(bookings);
  }

  return {
    ok: true,
    bookingId,
    transactionId: txnId,
    ohnpayStatus: order.status,
    bookingStatus: "PENDING",
    transitioned: false,
    paid: false,
  };
  } finally {
    await r.del(lockKey).catch(() => {});
  }
}

export function getActiveNotifyChannelsList(cfg: NotifyConfig, mailCfg: MailConfig): string[] {
  const active: string[] = [];
  if (cfg.emailEnabled && isSmtpConfigured(mailCfg)) active.push("อีเมล");
  if (cfg.ntfyEnabled && cfg.ntfyTopic) active.push(`ntfy (${cfg.ntfyTopic})`);
  if (cfg.telegramEnabled && cfg.telegramBotToken && cfg.telegramChatId) active.push("Telegram");
  if (cfg.discordEnabled && cfg.discordWebhookUrl) active.push("Discord");
  return active;
}

/* --------------------------------------------------------------------------
   Bookings (slips stored separately under RK.slip(bookingId) for fast polling!)
   -------------------------------------------------------------------------- */
export type BookingsMap = Record<string, Record<string, BookingSlot>>;

export async function getBookingsMap(): Promise<BookingsMap> {
  const r = requireRedis();
  const raw = await r.get<BookingsMap>(RK.bookings);
  const map: BookingsMap = raw && typeof raw === "object" ? raw : {};
  const today = getDateStrOffset(0);
  let dirty = false;
  for (const d of Object.keys(map)) {
    if (d < today) {
      delete map[d];
      dirty = true;
    }
  }
  if (dirty) {
    await r.set(RK.bookings, map);
  }
  return map;
}

export async function saveBookingsMap(map: BookingsMap): Promise<void> {
  const r = requireRedis();
  await r.set(RK.bookings, map);
}

export async function saveSlipImage(bookingId: string, dataUrl: string): Promise<void> {
  const r = requireRedis();
  await r.set(RK.slip(bookingId), dataUrl, { ex: SLIP_TTL_SEC });
}

export async function getSlipImage(bookingId: string): Promise<string | null> {
  const r = requireRedis();
  const v = await r.get<string>(RK.slip(bookingId));
  return typeof v === "string" ? v : null;
}

/* --------------------------------------------------------------------------
   Members & Sessions
   -------------------------------------------------------------------------- */
export async function getMemberById(memberId: string): Promise<MemberUser | null> {
  const r = requireRedis();
  const u = await r.hget<MemberUser>(RK.members, memberId);
  return u || null;
}

export async function getMemberByEmail(email: string): Promise<MemberUser | null> {
  const r = requireRedis();
  const clean = email.trim().toLowerCase();
  if (!clean) return null;
  const id = await r.hget<string>(RK.memberByEmail, clean);
  if (!id) return null;
  return getMemberById(String(id));
}

export async function saveMember(u: MemberUser): Promise<void> {
  const r = requireRedis();
  await r.hset(RK.members, { [u.id]: u });
  await r.hset(RK.memberByEmail, { [u.email.toLowerCase()]: u.id });
}

export async function listAllMembers(): Promise<MemberUser[]> {
  const r = requireRedis();
  const all = await r.hgetall<Record<string, MemberUser>>(RK.members);
  if (!all) return [];
  return Object.values(all).filter(Boolean);
}

export async function getMembersCount(): Promise<number> {
  const r = requireRedis();
  try {
    return Number(await r.hlen(RK.members)) || 0;
  } catch {
    return 0;
  }
}

export async function createMemberSession(memberId: string): Promise<string> {
  const r = requireRedis();
  const token = crypto.randomBytes(32).toString("hex");
  await r.set(RK.memberSession(token), memberId, { ex: MEMBER_SESSION_TTL_SEC });
  await r.sadd(RK.memberSessionsIndex(memberId), token);
  return token;
}

export async function revokeMemberSession(token: string): Promise<void> {
  const r = requireRedis();
  await r.del(RK.memberSession(token));
}

export async function revokeAllMemberSessions(memberId: string): Promise<void> {
  const r = requireRedis();
  const tokens = await r.smembers<string[]>(RK.memberSessionsIndex(memberId));
  if (Array.isArray(tokens) && tokens.length > 0) {
    await Promise.all(tokens.map((t) => r.del(RK.memberSession(t))));
  }
  await r.del(RK.memberSessionsIndex(memberId));
}

export async function getAuthenticatedMember(req: Request): Promise<MemberUser | null> {
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const tok = cookies[MEMBER_COOKIE];
  if (!tok) return null;
  const r = requireRedis();
  const memberId = await r.get<string>(RK.memberSession(tok));
  if (!memberId) return null;
  return getMemberById(String(memberId));
}

export async function createAdminSession(username: string): Promise<string> {
  const r = requireRedis();
  const token = crypto.randomBytes(32).toString("hex");
  const sess: AdminSession = { token, username, createdAt: Date.now() };
  await r.set(RK.adminSession(token), sess, { ex: ADMIN_SESSION_TTL_SEC });
  return token;
}

export async function revokeAdminSession(token: string): Promise<void> {
  const r = requireRedis();
  await r.del(RK.adminSession(token));
}

export async function getAuthenticatedAdmin(req: Request): Promise<AdminSession | null> {
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const tok = cookies[ADMIN_COOKIE];
  if (!tok) return null;
  const r = requireRedis();
  const sess = await r.get<AdminSession>(RK.adminSession(tok));
  return sess || null;
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUser = (process.env.ADMIN_USERNAME || "admin").trim();
  const expectedPass = (process.env.ADMIN_PASSWORD || process.env.ADMIN_PIN || "@@fc1234").trim();
  return safeEqual(username.trim(), expectedUser) && safeEqual(password, expectedPass);
}

/* --------------------------------------------------------------------------
   OTP & Password Reset
   -------------------------------------------------------------------------- */
export async function saveOtpChallenge(ch: OtpChallenge): Promise<void> {
  const r = requireRedis();
  await r.set(RK.otp(ch.id), ch, { ex: 600 });
}

export async function getOtpChallenge(id: string): Promise<OtpChallenge | null> {
  const r = requireRedis();
  return (await r.get<OtpChallenge>(RK.otp(id))) || null;
}

export async function deleteOtpChallenge(id: string): Promise<void> {
  const r = requireRedis();
  await r.del(RK.otp(id));
}

export async function saveResetToken(token: string, memberId: string): Promise<void> {
  const r = requireRedis();
  await r.set(RK.resetToken(token), memberId, { ex: 900 });
}

export async function consumeResetToken(token: string): Promise<string | null> {
  const r = requireRedis();
  const mid = await r.get<string>(RK.resetToken(token));
  if (!mid) return null;
  await r.del(RK.resetToken(token));
  return String(mid);
}

/* --------------------------------------------------------------------------
   Loyalty 10+1 Engine & Active Window
   -------------------------------------------------------------------------- */
export function applyLoyaltyAward(u: MemberUser, paidHours: number) {
  const add = Math.max(0, Math.floor(Number(paidHours) || 0));
  u.loyaltyHours = Math.max(0, Number(u.loyaltyHours || 0)) + add;
  u.freeHours = Math.max(0, Number(u.freeHours || 0));
  let earnedFree = 0;
  while (u.loyaltyHours >= 10) {
    u.loyaltyHours -= 10;
    u.freeHours += 1;
    earnedFree += 1;
  }
  return { earnedFree, loyaltyHours: u.loyaltyHours, freeHours: u.freeHours };
}

export function slotOwnedBy(
  slot: BookingSlot | null | undefined,
  memberId: string | null,
  ticketId?: string
): boolean {
  if (!slot) return false;
  if (memberId && slot.memberId === memberId) return true;
  if (!slot.memberId && ticketId && slot.ticketId === ticketId) return true;
  if (ticketId && slot.clientTicketId && slot.clientTicketId === ticketId) return true;
  return false;
}

export function findActiveSessionWindow(
  bookings: BookingsMap,
  memberId: string | null,
  ticketId?: string,
  nowMs = Date.now()
) {
  const bkk = getBangkokParts(nowMs);
  const curSlot = bookings[bkk.dateStr]?.[String(bkk.hour)] || null;
  if (!curSlot) return null;
  if (curSlot.status !== "CONFIRMED" && curSlot.status !== "PLAYING") return null;
  if (!slotOwnedBy(curSlot, memberId, ticketId)) return null;

  let endMs = slotEndEpochMs(bkk.dateStr, bkk.hour);
  let endHour = (bkk.hour + 1) % 24;
  let count = 1;
  for (let step = 1; step <= 12; step++) {
    const probeMs = slotStartEpochMs(bkk.dateStr, bkk.hour) + step * 3600 * 1000;
    const pb = getBangkokParts(probeMs);
    const nextSlot = bookings[pb.dateStr]?.[String(pb.hour)] || null;
    if (
      nextSlot &&
      (nextSlot.status === "CONFIRMED" || nextSlot.status === "PLAYING") &&
      slotOwnedBy(nextSlot, memberId, ticketId)
    ) {
      endMs = slotEndEpochMs(pb.dateStr, pb.hour);
      endHour = (pb.hour + 1) % 24;
      count += 1;
    } else {
      break;
    }
  }
  return {
    currentSlot: curSlot,
    startHour: bkk.hour,
    endHour,
    endMs,
    count,
  };
}

/* --------------------------------------------------------------------------
   Snapshot Builder (Matches jkhub-lobby.js contract 100%!)
   -------------------------------------------------------------------------- */
export async function buildSnapshot(
  adminObj: AdminSession | null,
  memberObj: MemberUser | null
) {
  const [settings, catalog, hostStatus, bookings, mailCfg, notifyCfg, ohnpayCfg, memberCount] =
    await Promise.all([
      getSettings(),
      getCatalog(),
      getHostStatus(),
      getBookingsMap(),
      getMailConfig(),
      getNotifyConfig(),
      getOhnPayConfig(),
      getMembersCount(),
    ]);

  const now = Date.now();
  const today = getDateStrOffset(0, now);
  const tomorrow = getDateStrOffset(1, now);
  const dates = Array.from({ length: 7 }, (_, i) => getDateStrOffset(i, now));
  const isAdmin = !!adminObj;

  const cleanBookings: Record<string, Record<string, Partial<BookingSlot>>> = {};
  const pendingMap = new Map<string, PendingBookingSummary>();

  for (const d of dates) {
    const dayMap = bookings[d] || {};
    cleanBookings[d] = {};
    for (const hKey of Object.keys(dayMap)) {
      const s = dayMap[hKey];
      if (!s) continue;
      if (isAdmin) {
        cleanBookings[d][hKey] = {
          ...s,
          slipDataUrl: null,
        };
        if (s.status === "PENDING") {
          const ex = pendingMap.get(s.bookingId);
          if (ex) {
            if (!ex.hours.includes(s.hour)) ex.hours.push(s.hour);
            ex.hours.sort((a, b) => a - b);
            ex.hoursCount = ex.hours.length;
            if (s.hasSlip) ex.hasSlip = true;
          } else {
            pendingMap.set(s.bookingId, {
              bookingId: s.bookingId,
              playerName: s.playerName,
              email: s.email,
              contact: s.contact,
              date: s.date,
              hours: [s.hour],
              hoursCount: 1,
              amount: s.amount,
              hasSlip: Boolean(s.hasSlip),
              slipDataUrl: null,
              paymentMethod: s.paymentMethod,
              ohnpayTransactionId: s.ohnpayTransactionId || null,
              ohnpayStatus: s.ohnpayStatus || null,
              ohnpayReference: s.ohnpayReference || null,
              ohnpaySenderName: s.ohnpaySenderName || null,
              ohnpayPaidAmount: s.ohnpayPaidAmount || null,
              createdAt: s.createdAt,
              expiresAt: s.expiresAt,
            });
          }
        }
      } else {
        const isOwner = Boolean(memberObj && s.memberId && s.memberId === memberObj.id);
        cleanBookings[d][hKey] = {
          bookingId: s.bookingId,
          memberId: s.memberId || null,
          ticketId: s.ticketId,
          playerName: s.playerName,
          date: s.date,
          hour: s.hour,
          status: s.status,
          amount: s.amount,
          hoursCount: s.hoursCount,
          paymentMethod: isOwner ? s.paymentMethod : undefined,
          ohnpayStatus: isOwner ? s.ohnpayStatus || null : undefined,
          ohnpayPaymentUrl: isOwner && s.status === "PENDING" ? s.ohnpayPaymentUrl || null : undefined,
          gameTitle: s.gameTitle,
          createdAt: s.createdAt,
          expiresAt: s.expiresAt,
        };
      }
    }
  }

  return {
    ok: true,
    cloudMode: true,
    serverTime: now,
    today,
    tomorrow,
    dates,
    maxBookingDays: 7,
    currentHour: getBangkokParts(now).hour,
    onlineClients: 1,
    hostOnline: hostStatus.online,
    hostLastSeen: hostStatus.lastSeen,
    hostUrl: hostStatus.hostUrl,
    settings,
    catalog,
    bookings: cleanBookings,
    activeStreams: hostStatus.activeStreams,
    isAdmin,
    adminUsername: adminObj?.username || null,
    memberCount,
    mailReady: isSmtpConfigured(mailCfg),
    ohnpayReady: isOhnPayConfigured(ohnpayCfg),
    ohnpayMode: ohnpayCfg.mode,
    bridgeReady: Boolean((process.env.STREAM_BRIDGE_SECRET || "").trim()),
    notifyChannels: isAdmin ? getActiveNotifyChannelsList(notifyCfg, mailCfg) : [],
    pendingBookings: isAdmin ? Array.from(pendingMap.values()) : [],
    ohnpayConfig: isAdmin
      ? {
          enabled: ohnpayCfg.enabled,
          mode: ohnpayCfg.mode,
          apiKey: ohnpayCfg.apiKey,
          hasSecretKey: Boolean(ohnpayCfg.secretKey),
          hasWebhookSecret: Boolean(ohnpayCfg.webhookSecret),
          paymentMethods: ohnpayCfg.paymentMethods,
          ready: isOhnPayConfigured(ohnpayCfg),
        }
      : undefined,
    mailConfig: isAdmin
      ? {
          enabled: mailCfg.enabled,
          smtpHost: mailCfg.smtpHost,
          smtpPort: mailCfg.smtpPort,
          smtpUser: mailCfg.smtpUser,
          hasPassword: Boolean(mailCfg.smtpPass),
          fromName: mailCfg.fromName,
          mockOtp: mailCfg.mockOtp,
        }
      : undefined,
    notifyConfig: isAdmin
      ? {
          emailEnabled: notifyCfg.emailEnabled,
          adminEmail: notifyCfg.adminEmail,
          ntfyEnabled: notifyCfg.ntfyEnabled,
          ntfyServer: notifyCfg.ntfyServer,
          ntfyTopic: notifyCfg.ntfyTopic,
          telegramEnabled: notifyCfg.telegramEnabled,
          hasTelegramToken: Boolean(notifyCfg.telegramBotToken),
          telegramChatId: notifyCfg.telegramChatId,
          discordEnabled: notifyCfg.discordEnabled,
          hasDiscordWebhook: Boolean(notifyCfg.discordWebhookUrl),
        }
      : undefined,
    member: memberObj
      ? {
          id: memberObj.id,
          email: memberObj.email,
          phone: memberObj.phone,
          displayName: memberObj.displayName,
          loyaltyHours: Math.max(0, Number(memberObj.loyaltyHours || 0)),
          freeHours: Math.max(0, Number(memberObj.freeHours || 0)),
          totalBookings: Math.max(0, Number(memberObj.totalBookings || 0)),
          totalSpent: Math.max(0, Number(memberObj.totalSpent || 0)),
        }
      : null,
  };
}

/* --------------------------------------------------------------------------
   Member Booking History (Persisted permanently per member in Redis)
   -------------------------------------------------------------------------- */
export async function getMemberHistory(memberId: string): Promise<MemberHistoryEntry[]> {
  const r = requireRedis();
  const list = await r.get<MemberHistoryEntry[]>(RK.memberHistory(memberId));
  return Array.isArray(list) ? list : [];
}

export async function recordMemberHistory(
  memberId: string | null | undefined,
  entry: MemberHistoryEntry
): Promise<void> {
  if (!memberId) return;
  const r = requireRedis();
  const cur = await getMemberHistory(memberId);
  const filtered = cur.filter((e) => e.bookingId !== entry.bookingId);
  const next = [entry, ...filtered].slice(0, 100);
  await r.set(RK.memberHistory(memberId), next);
}

export async function updateMemberHistoryStatus(
  memberId: string | null | undefined,
  bookingId: string,
  status: MemberHistoryEntry["status"]
): Promise<void> {
  if (!memberId || !bookingId) return;
  const r = requireRedis();
  const cur = await getMemberHistory(memberId);
  let changed = false;
  const next = cur.map((e) => {
    if (e.bookingId === bookingId) {
      changed = true;
      return { ...e, status, updatedAt: Date.now() };
    }
    return e;
  });
  if (changed) {
    await r.set(RK.memberHistory(memberId), next);
  }
}

/* --------------------------------------------------------------------------
   Coupon / Promo Code Engine
   -------------------------------------------------------------------------- */
export function normalizeCouponCode(raw: unknown): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 24);
}

export async function listCoupons(): Promise<CouponRecord[]> {
  const r = requireRedis();
  const all = await r.hgetall<Record<string, CouponRecord>>(RK.coupons);
  if (!all) return [];
  return Object.values(all)
    .filter(Boolean)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function getCoupon(code: string): Promise<CouponRecord | null> {
  const clean = normalizeCouponCode(code);
  if (!clean) return null;
  const r = requireRedis();
  const c = await r.hget<CouponRecord>(RK.coupons, clean);
  return c || null;
}

export async function saveCoupon(coupon: CouponRecord): Promise<void> {
  const r = requireRedis();
  const clean = normalizeCouponCode(coupon.code);
  await r.hset(RK.coupons, { [clean]: { ...coupon, code: clean } });
}

export async function deleteCoupon(code: string): Promise<void> {
  const clean = normalizeCouponCode(code);
  if (!clean) return;
  const r = requireRedis();
  await r.hdel(RK.coupons, clean);
}

export async function validateCouponForBooking(params: {
  code: string;
  baseTotal: number;
  hoursCount: number;
  member: MemberUser | null;
}): Promise<CouponValidationResult> {
  const clean = normalizeCouponCode(params.code);
  const baseTotal = Math.max(0, Number(params.baseTotal || 0));
  if (!clean) {
    return { valid: false, reason: "กรุณากรอกโค้ดส่วนลด", discountAmount: 0, finalTotal: baseTotal };
  }
  const c = await getCoupon(clean);
  if (!c) {
    return { valid: false, reason: `ไม่พบโค้ด "${clean}"`, discountAmount: 0, finalTotal: baseTotal };
  }
  if (!c.active) {
    return { valid: false, reason: `โค้ด "${clean}" ปิดใช้งานชั่วคราว`, discountAmount: 0, finalTotal: baseTotal };
  }
  if (c.expiresAt && Date.now() > c.expiresAt) {
    return { valid: false, reason: `โค้ด "${clean}" หมดอายุแล้ว`, discountAmount: 0, finalTotal: baseTotal };
  }
  if (c.usageLimit > 0 && Number(c.usedCount || 0) >= c.usageLimit) {
    return { valid: false, reason: `โค้ด "${clean}" ถูกใช้ครบจำนวนสิทธิ์แล้ว`, discountAmount: 0, finalTotal: baseTotal };
  }
  if (c.minHours > 0 && params.hoursCount < c.minHours) {
    return {
      valid: false,
      reason: `โค้ด "${clean}" ใช้ได้เมื่อจองอย่างน้อย ${c.minHours} ชั่วโมง`,
      discountAmount: 0,
      finalTotal: baseTotal,
    };
  }
  const maxHours = Number(c.maxHours || 0);
  if (maxHours > 0 && params.hoursCount > maxHours) {
    return {
      valid: false,
      reason: `โค้ด "${clean}" ใช้ได้สูงสุด ${maxHours} ชั่วโมงต่อรายการ`,
      discountAmount: 0,
      finalTotal: baseTotal,
    };
  }
  const maxHoursPerMember = Number(c.maxHoursPerMember || 0);
  if (maxHoursPerMember > 0 && params.member) {
    const usedHoursByMe = Number((c.usedHoursBy && c.usedHoursBy[params.member.id]) || 0);
    const remainingHours = Math.max(0, maxHoursPerMember - usedHoursByMe);
    if (remainingHours <= 0) {
      return {
        valid: false,
        reason: `คุณใช้โค้ด "${clean}" ครบโควตา ${maxHoursPerMember} ชั่วโมง/คนแล้ว`,
        discountAmount: 0,
        finalTotal: baseTotal,
      };
    }
    if (params.hoursCount > remainingHours) {
      return {
        valid: false,
        reason: `โค้ด "${clean}" เหลือสิทธิ์ให้คุณอีก ${remainingHours} ชั่วโมง (ใช้ไปแล้ว ${usedHoursByMe}/${maxHoursPerMember} ชม.)`,
        discountAmount: 0,
        finalTotal: baseTotal,
      };
    }
  }
  if (c.minSpend > 0 && baseTotal < c.minSpend) {
    return {
      valid: false,
      reason: `โค้ด "${clean}" ใช้ได้เมื่อมียอดขั้นต่ำ ฿${c.minSpend}`,
      discountAmount: 0,
      finalTotal: baseTotal,
    };
  }
  if (c.firstTimeOnly && params.member && Number(params.member.totalBookings || 0) > 0) {
    return {
      valid: false,
      reason: `โค้ด "${clean}" สำหรับลูกค้าใหม่ที่ยังไม่เคยจองเท่านั้น`,
      discountAmount: 0,
      finalTotal: baseTotal,
    };
  }
  if (c.perMemberLimit > 0 && params.member) {
    const usedByMe = Number((c.usedBy && c.usedBy[params.member.id]) || 0);
    if (usedByMe >= c.perMemberLimit) {
      return {
        valid: false,
        reason: `คุณใช้โค้ด "${clean}" ครบสิทธิ์แล้ว (${c.perMemberLimit} ครั้ง/คน)`,
        discountAmount: 0,
        finalTotal: baseTotal,
      };
    }
  }

  let discountAmount = 0;
  if (c.discountType === "PERCENT") {
    discountAmount = Math.round((baseTotal * Math.min(100, Math.max(0, c.discountValue))) / 100);
    if (c.maxDiscount > 0) discountAmount = Math.min(discountAmount, c.maxDiscount);
  } else {
    discountAmount = Math.max(0, Math.round(Number(c.discountValue || 0)));
  }
  discountAmount = Math.min(discountAmount, baseTotal);
  const finalTotal = Math.max(0, baseTotal - discountAmount);

  return {
    valid: true,
    code: c.code,
    discountAmount,
    finalTotal,
    coupon: {
      code: c.code,
      discountType: c.discountType,
      discountValue: c.discountValue,
      note: c.note || "",
    },
  };
}

export async function consumeCouponUsage(code: string, memberId: string | null, hoursCount = 0): Promise<void> {
  const c = await getCoupon(code);
  if (!c) return;
  c.usedCount = Number(c.usedCount || 0) + 1;
  if (memberId) {
    if (!c.usedBy || typeof c.usedBy !== "object") c.usedBy = {};
    c.usedBy[memberId] = Number(c.usedBy[memberId] || 0) + 1;
    const hrs = Math.max(0, Math.floor(Number(hoursCount || 0)));
    if (hrs > 0) {
      if (!c.usedHoursBy || typeof c.usedHoursBy !== "object") c.usedHoursBy = {};
      c.usedHoursBy[memberId] = Number(c.usedHoursBy[memberId] || 0) + hrs;
    }
  }
  await saveCoupon(c);
}

/* --------------------------------------------------------------------------
   T-10m Upcoming Booking Reminders (Admin PC Wake-Up + Customer Email)
   -------------------------------------------------------------------------- */
export async function checkAndSendUpcomingReminders(force = false): Promise<{
  checked: boolean;
  sentCount: number;
}> {
  const r = requireRedis();
  if (!force) {
    // 45s distributed lock so polling /state doesn't hammer Redis or SMTP
    const acquired = await r.set(RK.reminderLock, "1", { nx: true, ex: 45 });
    if (!acquired) return { checked: false, sentCount: 0 };
  }

  const now = Date.now();
  const [bookings, settings, hostStatus, notifyCfg, mailCfg] = await Promise.all([
    getBookingsMap(),
    getSettings(),
    getHostStatus(),
    getNotifyConfig(),
    getMailConfig(),
  ]);

  const checkDates = [getDateStrOffset(0, now), getDateStrOffset(1, now)];
  let dirty = false;
  const toNotify: Array<{
    bookingId: string;
    playerName: string;
    email: string;
    date: string;
    hour: number;
    sendAdmin: boolean;
    sendCustomer: boolean;
  }> = [];

  for (const d of checkDates) {
    const dm = bookings[d];
    if (!dm) continue;
    for (const hStr of Object.keys(dm)) {
      const s = dm[hStr];
      if (!s || s.status !== "CONFIRMED") continue;
      // Only remind for the FIRST hour of a contiguous booking block
      const prevH = Number(hStr) - 1;
      const prevSlot = prevH >= 0 ? dm[String(prevH)] : null;
      if (prevSlot && prevSlot.bookingId === s.bookingId) continue;

      const startMs = slotStartEpochMs(d, Number(hStr));
      const diffMs = startMs - now;
      // Trigger window: 10.5 min before start down to 4 min after start
      if (diffMs <= 10.5 * 60 * 1000 && diffMs >= -4 * 60 * 1000) {
        const sendAdmin = !s.adminReminder10mSent;
        const sendCustomer = !s.customerReminder10mSent && Boolean(s.email);
        if (sendAdmin || sendCustomer) {
          s.adminReminder10mSent = true;
          s.customerReminder10mSent = true;
          s.reminder10mSent = true;
          dirty = true;
          toNotify.push({
            bookingId: s.bookingId,
            playerName: s.playerName,
            email: s.email,
            date: d,
            hour: Number(hStr),
            sendAdmin,
            sendCustomer,
          });
        }
      }
    }
  }

  if (dirty) {
    await saveBookingsMap(bookings);
  }

  let sentCount = 0;
  for (const item of toNotify) {
    const jobs: Promise<unknown>[] = [];
    if (item.sendAdmin) {
      jobs.push(
        sendAdminUpcomingReminderAll({
          bookingId: item.bookingId,
          playerName: item.playerName,
          email: item.email,
          date: item.date,
          hour: item.hour,
          hostOnline: hostStatus.online,
          shopName: settings.shopName,
          notifyCfg,
          mailCfg,
        })
      );
    }
    if (item.sendCustomer) {
      jobs.push(
        sendCustomerReminder10mEmail({
          toEmail: item.email,
          displayName: item.playerName,
          date: item.date,
          hour: item.hour,
          shopName: settings.shopName,
          mailCfg,
        })
      );
    }
    await Promise.allSettled(jobs);
    sentCount += 1;
  }

  return { checked: true, sentCount };
}
