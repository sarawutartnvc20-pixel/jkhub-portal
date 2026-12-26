import { Redis } from "@upstash/redis";

let cachedRedis: Redis | null = null;

export function getJkRedis(): Redis | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ""
  ).trim();
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ""
  ).trim();
  if (!url || !token) return null;
  if (!cachedRedis) {
    cachedRedis = new Redis({ url, token });
  }
  return cachedRedis;
}

export const RK = {
  settings: "jkhub:v2:settings",
  catalog: "jkhub:v2:catalog",
  hostStatus: "jkhub:v2:host_status",
  bookings: "jkhub:v2:bookings",
  slip: (bookingId: string) => `jkhub:v2:slip:${bookingId}`,
  members: "jkhub:v2:members",
  memberByEmail: "jkhub:v2:member_email_idx",
  memberSession: (token: string) => `jkhub:v2:sess:${token}`,
  memberSessionsIndex: (memberId: string) => `jkhub:v2:msess_idx:${memberId}`,
  adminSession: (token: string) => `jkhub:v2:adm_sess:${token}`,
  otp: (challengeId: string) => `jkhub:v2:otp:${challengeId}`,
  resetToken: (token: string) => `jkhub:v2:reset:${token}`,
  mailConfig: "jkhub:v2:mail_config",
  notifyConfig: "jkhub:v2:notify_config",
  ohnpayConfig: "jkhub:v2:ohnpay_config",
  ohnpayOrder: (transactionId: string) => `jkhub:v2:op_ord:${transactionId}`,
  ohnpayBooking: (bookingId: string) => `jkhub:v2:op_bk:${bookingId}`,
  ohnpayEvent: (eventId: string) => `jkhub:v2:op_evt:${eventId}`,
  kickQueue: "jkhub:v2:kick_queue",
  memberHistory: (memberId: string) => `jkhub:v2:mhist:${memberId}`,
  coupons: "jkhub:v2:coupons",
  reminderLock: "jkhub:v2:rem_lock",
};
