import { Redis } from "@upstash/redis";
import crypto from "crypto";

export type SwitchStorageMode = "redis" | "memory";

export interface QueueFullStatus {
  queueFull: boolean;
  updatedAt: number;
  storageMode: SwitchStorageMode;
}

const REDIS_KEY = "jkhub:queue_full_status";
const DEFAULT_ADMIN_PIN = "@@fc1234";
const DEFAULT_STREAM_URL = "https://play-jkhub.duckdns.org/";

// Local dev / pre-Redis fallback in memory
const globalForQueueFull = globalThis as unknown as {
  __jkhubQueueFullFallback?: { queueFull: boolean; updatedAt: number };
};

function getRedisClient(): Redis | null {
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
  return new Redis({ url, token });
}

export function resolveStreamUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_STREAM_URL || "").trim();
  if (
    raw &&
    /^https:\/\/[a-z0-9.-]+/i.test(raw) &&
    !/localhost|127\.0\.0\.1/i.test(raw)
  ) {
    return raw.endsWith("/") ? raw : `${raw}/`;
  }
  return DEFAULT_STREAM_URL;
}

export function verifyAdminPin(inputPin: string): boolean {
  const expected = (process.env.ADMIN_PIN || DEFAULT_ADMIN_PIN).trim();
  const candidate = inputPin.trim();
  if (!candidate || !expected) return false;

  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function getQueueFullStatus(): Promise<QueueFullStatus> {
  const redis = getRedisClient();

  if (redis) {
    try {
      const saved = await redis.get<{ queueFull?: boolean; updatedAt?: number }>(
        REDIS_KEY
      );
      if (saved && typeof saved.queueFull === "boolean") {
        return {
          queueFull: saved.queueFull,
          updatedAt:
            typeof saved.updatedAt === "number" ? saved.updatedAt : Date.now(),
          storageMode: "redis",
        };
      }
      return {
        queueFull: process.env.QUEUE_FULL === "true",
        updatedAt: Date.now(),
        storageMode: "redis",
      };
    } catch (err) {
      console.error("[JKHub] Redis read error:", err);
    }
  }

  const mem = globalForQueueFull.__jkhubQueueFullFallback;
  return {
    queueFull: mem ? mem.queueFull : process.env.QUEUE_FULL === "true",
    updatedAt: mem ? mem.updatedAt : Date.now(),
    storageMode: "memory",
  };
}

export async function setQueueFullStatus(
  queueFull: boolean
): Promise<QueueFullStatus> {
  const payload = {
    queueFull: Boolean(queueFull),
    updatedAt: Date.now(),
  };

  const redis = getRedisClient();
  if (redis) {
    await redis.set(REDIS_KEY, payload);
    return {
      ...payload,
      storageMode: "redis",
    };
  }

  globalForQueueFull.__jkhubQueueFullFallback = payload;
  return {
    ...payload,
    storageMode: "memory",
  };
}
