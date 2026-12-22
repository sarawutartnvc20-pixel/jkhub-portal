import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  buildClearCookie,
  buildSessionCookie,
  hashPassword,
  MEMBER_COOKIE,
  parseCookieHeader,
  verifyPassword,
} from "@/lib/jkhub/crypto";
import {
  buildSnapshot,
  consumeResetToken,
  createMemberSession,
  deleteOtpChallenge,
  getAuthenticatedAdmin,
  getMailConfig,
  getMemberByEmail,
  getMemberById,
  getOtpChallenge,
  getSettings,
  revokeAllMemberSessions,
  revokeMemberSession,
  saveMember,
  saveOtpChallenge,
  saveResetToken,
} from "@/lib/jkhub/store";
import { isSmtpConfigured, sendOtpEmail } from "@/lib/jkhub/smtp";
import type { MemberUser, OtpChallenge } from "@/lib/jkhub/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function genOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function buildOtpResponsePayload(
  email: string,
  challengeId: string,
  code: string,
  mailRes: { sent: boolean; reason?: string },
  mockOtp: boolean
) {
  const showMock = Boolean(mockOtp);
  return {
    ok: true,
    requireOtp: true,
    challengeId,
    email,
    emailSent: Boolean(mailRes?.sent),
    emailError: mailRes?.sent ? undefined : mailRes?.reason,
    mockOtp: showMock,
    ...(showMock ? { devOtpCode: code } : {}),
  };
}

export async function POST(
  req: Request,
  context: { params: Promise<{ action: string }> }
) {
  const { action } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Record<string, string>;

  try {
    if (action === "register") {
      const email = String(body.email || "").trim().toLowerCase();
      const phone = String(body.phone || "").trim().slice(0, 32);
      const displayName = String(body.displayName || "").trim().slice(0, 48);
      const password = String(body.password || "");

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ ok: false, message: "รูปแบบอีเมลไม่ถูกต้อง" }, { status: 400 });
      }
      if (!displayName) {
        return NextResponse.json({ ok: false, message: "กรุณากรอกชื่อที่แสดงในตาราง" }, { status: 400 });
      }
      if (password.length < 6) {
        return NextResponse.json({ ok: false, message: "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร" }, { status: 400 });
      }
      const exists = await getMemberByEmail(email);
      if (exists) {
        return NextResponse.json(
          { ok: false, message: "อีเมลนี้สมัครสมาชิกไว้แล้ว กรุณาเข้าสู่ระบบ" },
          { status: 409 }
        );
      }

      const [mailCfg, settings] = await Promise.all([getMailConfig(), getSettings()]);
      const { salt, hash } = hashPassword(password);
      const code = genOtpCode();
      const ch: OtpChallenge = {
        id: "otp_" + crypto.randomBytes(8).toString("hex"),
        purpose: "register",
        code,
        email,
        phone,
        displayName,
        passHash: hash,
        passSalt: salt,
        attempts: 0,
        createdAt: Date.now(),
        expiresAt: Date.now() + 10 * 60 * 1000,
      };
      await saveOtpChallenge(ch);

      const useMock = Boolean(mailCfg.mockOtp || !isSmtpConfigured(mailCfg));
      const mailRes = useMock
        ? { sent: false, reason: "MOCK_MODE" }
        : await sendOtpEmail(mailCfg, email, displayName, code, "register", settings.shopName);

      if (!useMock && !mailRes.sent) {
        return NextResponse.json(
          {
            ok: false,
            message: `ส่งอีเมล OTP ไม่สำเร็จ (${mailRes.reason || "SMTP Error"}) — กรุณาแจ้งแอดมิน`,
          },
          { status: 502 }
        );
      }

      return NextResponse.json(buildOtpResponsePayload(email, ch.id, code, mailRes, useMock));
    }

    if (action === "login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const u = await getMemberByEmail(email);
      if (!u || !verifyPassword(password, u.passSalt, u.passHash)) {
        return NextResponse.json({ ok: false, message: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 });
      }

      const [mailCfg, settings] = await Promise.all([getMailConfig(), getSettings()]);
      const code = genOtpCode();
      const ch: OtpChallenge = {
        id: "otp_" + crypto.randomBytes(8).toString("hex"),
        purpose: "login",
        code,
        memberId: u.id,
        email: u.email,
        displayName: u.displayName,
        attempts: 0,
        createdAt: Date.now(),
        expiresAt: Date.now() + 10 * 60 * 1000,
      };
      await saveOtpChallenge(ch);

      const useMock = Boolean(mailCfg.mockOtp || !isSmtpConfigured(mailCfg));
      const mailRes = useMock
        ? { sent: false, reason: "MOCK_MODE" }
        : await sendOtpEmail(mailCfg, u.email, u.displayName, code, "login", settings.shopName);

      if (!useMock && !mailRes.sent) {
        return NextResponse.json(
          {
            ok: false,
            message: `ส่งอีเมล OTP ไม่สำเร็จ (${mailRes.reason || "SMTP Error"})`,
          },
          { status: 502 }
        );
      }

      return NextResponse.json(buildOtpResponsePayload(u.email, ch.id, code, mailRes, useMock));
    }

    if (action === "verify-otp") {
      const ch = await getOtpChallenge(String(body.challengeId || ""));
      const code = String(body.code || "").trim();
      if (!ch || Date.now() > ch.expiresAt) {
        return NextResponse.json({ ok: false, message: "รหัส OTP หมดอายุ กรุณาขอรหัสใหม่" }, { status: 400 });
      }
      if (ch.attempts >= 5) {
        await deleteOtpChallenge(ch.id);
        return NextResponse.json({ ok: false, message: "กรอกรหัสผิดเกินกำหนด กรุณาขอรหัสใหม่" }, { status: 429 });
      }
      if (ch.code !== code) {
        ch.attempts += 1;
        await saveOtpChallenge(ch);
        return NextResponse.json({ ok: false, message: "รหัส OTP ไม่ถูกต้อง" }, { status: 400 });
      }

      await deleteOtpChallenge(ch.id);
      let user: MemberUser | null = null;
      if (ch.purpose === "register") {
        user = {
          id: "u_" + crypto.randomBytes(8).toString("hex"),
          email: ch.email,
          phone: ch.phone || "",
          displayName: ch.displayName,
          passHash: ch.passHash || "",
          passSalt: ch.passSalt || "",
          verified: true,
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
          totalBookings: 0,
          totalSpent: 0,
          loyaltyHours: 0,
          freeHours: 0,
        };
        await saveMember(user);
      } else if (ch.memberId) {
        user = await getMemberById(ch.memberId);
        if (user) {
          user.lastLoginAt = Date.now();
          user.verified = true;
          await saveMember(user);
        }
      }

      if (!user) {
        return NextResponse.json({ ok: false, message: "ไม่พบบัญชีสมาชิก" }, { status: 404 });
      }

      const token = await createMemberSession(user.id);
      const admin = await getAuthenticatedAdmin(req);
      const snap = await buildSnapshot(admin, user);
      const res = NextResponse.json({ ok: true, state: snap });
      res.headers.append("Set-Cookie", buildSessionCookie(MEMBER_COOKIE, token, 30 * 86400));
      return res;
    }

    if (action === "resend-otp") {
      const ch = await getOtpChallenge(String(body.challengeId || ""));
      if (!ch) {
        return NextResponse.json({ ok: false, message: "ไม่พบคำขอ OTP กรุณาลองใหม่" }, { status: 400 });
      }
      const [mailCfg, settings] = await Promise.all([getMailConfig(), getSettings()]);
      const code = genOtpCode();
      ch.code = code;
      ch.attempts = 0;
      ch.expiresAt = Date.now() + 10 * 60 * 1000;
      await saveOtpChallenge(ch);
      const useMock = Boolean(mailCfg.mockOtp || !isSmtpConfigured(mailCfg));
      const mailRes = useMock
        ? { sent: false, reason: "MOCK_MODE" }
        : await sendOtpEmail(mailCfg, ch.email, ch.displayName, code, ch.purpose, settings.shopName);
      return NextResponse.json(buildOtpResponsePayload(ch.email, ch.id, code, mailRes, useMock));
    }

    if (action === "forgot-password") {
      const email = String(body.email || "").trim().toLowerCase();
      const u = await getMemberByEmail(email);
      if (!u) {
        return NextResponse.json({ ok: false, message: "ไม่พบบัญชีที่ใช้อีเมลนี้" }, { status: 404 });
      }
      const [mailCfg, settings] = await Promise.all([getMailConfig(), getSettings()]);
      const code = genOtpCode();
      const ch: OtpChallenge = {
        id: "otp_" + crypto.randomBytes(8).toString("hex"),
        purpose: "reset",
        code,
        memberId: u.id,
        email: u.email,
        displayName: u.displayName,
        attempts: 0,
        createdAt: Date.now(),
        expiresAt: Date.now() + 10 * 60 * 1000,
      };
      await saveOtpChallenge(ch);
      const useMock = Boolean(mailCfg.mockOtp || !isSmtpConfigured(mailCfg));
      const mailRes = useMock
        ? { sent: false, reason: "MOCK_MODE" }
        : await sendOtpEmail(mailCfg, u.email, u.displayName, code, "reset", settings.shopName);
      return NextResponse.json(buildOtpResponsePayload(u.email, ch.id, code, mailRes, useMock));
    }

    if (action === "verify-reset-otp") {
      const ch = await getOtpChallenge(String(body.challengeId || ""));
      const code = String(body.code || "").trim();
      if (!ch || ch.purpose !== "reset" || Date.now() > ch.expiresAt) {
        return NextResponse.json({ ok: false, message: "รหัส OTP หมดอายุ กรุณาขอรหัสใหม่" }, { status: 400 });
      }
      if (ch.code !== code || !ch.memberId) {
        ch.attempts += 1;
        await saveOtpChallenge(ch);
        return NextResponse.json({ ok: false, message: "รหัส OTP ไม่ถูกต้อง" }, { status: 400 });
      }
      await deleteOtpChallenge(ch.id);
      const resetToken = crypto.randomBytes(24).toString("hex");
      await saveResetToken(resetToken, ch.memberId);
      return NextResponse.json({ ok: true, resetToken });
    }

    if (action === "reset-password") {
      const newPassword = String(body.newPassword || "");
      if (newPassword.length < 6) {
        return NextResponse.json({ ok: false, message: "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร" }, { status: 400 });
      }
      const memberId = await consumeResetToken(String(body.resetToken || ""));
      if (!memberId) {
        return NextResponse.json({ ok: false, message: "ลิงก์รีเซ็ตหมดอายุ กรุณาทำรายการใหม่" }, { status: 400 });
      }
      const u = await getMemberById(memberId);
      if (!u) {
        return NextResponse.json({ ok: false, message: "ไม่พบบัญชีสมาชิก" }, { status: 404 });
      }
      const { salt, hash } = hashPassword(newPassword);
      u.passSalt = salt;
      u.passHash = hash;
      await saveMember(u);
      await revokeAllMemberSessions(u.id);
      return NextResponse.json({ ok: true, message: "เปลี่ยนรหัสผ่านสำเร็จ กรุณาเข้าสู่ระบบใหม่" });
    }

    if (action === "logout") {
      const cookies = parseCookieHeader(req.headers.get("cookie"));
      if (cookies[MEMBER_COOKIE]) await revokeMemberSession(cookies[MEMBER_COOKIE]);
      const res = NextResponse.json({ ok: true });
      res.headers.append("Set-Cookie", buildClearCookie(MEMBER_COOKIE));
      return res;
    }

    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION" }, { status: 404 });
  } catch (err) {
    console.error(`[JKHub Cloud] POST /auth/${action} error:`, err);
    return NextResponse.json({ ok: false, message: "เกิดข้อผิดพลาดในระบบสมาชิก" }, { status: 500 });
  }
}
