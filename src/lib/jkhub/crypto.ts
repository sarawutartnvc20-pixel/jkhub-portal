import crypto from "crypto";

export const MEMBER_COOKIE = "jkMemberSession";
export const ADMIN_COOKIE = "jkAdminSession";

export function hashPassword(password: string, saltHex?: string) {
  const salt = saltHex || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return { salt, hash };
}

export function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): boolean {
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (!ba.length || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function buildSessionCookie(name: string, value: string, maxAgeSec: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAgeSec}`;
}

export function buildClearCookie(name: string): string {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0`;
}

export function getBridgeSecret(): string {
  return (process.env.STREAM_BRIDGE_SECRET || "").trim();
}

export function signStreamToken(claims: Record<string, unknown>, secret?: string): string {
  const sec = (secret || getBridgeSecret()).trim();
  if (!sec) throw new Error("STREAM_BRIDGE_SECRET not configured");
  const payloadB64 = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  const sigB64 = crypto.createHmac("sha256", sec).update(payloadB64).digest("base64url");
  return `${payloadB64}.${sigB64}`;
}
