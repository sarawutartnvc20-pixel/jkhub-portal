import crypto from "crypto";
import { getJkRedis, RK } from "./redis";
import { ADMIN_COOKIE, MEMBER_COOKIE, parseCookieHeader, safeEqual } from "./crypto";
import { getBangkokParts, getDateStrOffset, slotEndEpochMs, slotStartEpochMs } from "./time";
import { isSmtpConfigured } from "./smtp";
import type {
  ActiveStreamItem,
  AdminSession,
  BookingSlot,
  GameCatalog,
  HostStatus,
  KickRequest,
  MailConfig,
  MemberUser,
  NotifyConfig,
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
  const [settings, catalog, hostStatus, bookings, mailCfg, notifyCfg, memberCount] =
    await Promise.all([
      getSettings(),
      getCatalog(),
      getHostStatus(),
      getBookingsMap(),
      getMailConfig(),
      getNotifyConfig(),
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
              createdAt: s.createdAt,
              expiresAt: s.expiresAt,
            });
          }
        }
      } else {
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
    bridgeReady: Boolean((process.env.STREAM_BRIDGE_SECRET || "").trim()),
    notifyChannels: isAdmin ? getActiveNotifyChannelsList(notifyCfg, mailCfg) : [],
    pendingBookings: isAdmin ? Array.from(pendingMap.values()) : [],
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
        }
      : null,
  };
}
