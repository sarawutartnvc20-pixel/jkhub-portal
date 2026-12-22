import crypto from "crypto";
import net from "net";
import tls from "tls";
import type { MailConfig } from "./types";

function encodeMimeWord(str: string): string {
  return `=?UTF-8?B?${Buffer.from(String(str), "utf8").toString("base64")}?=`;
}

function wrapBase64(str: string): string {
  return Buffer.from(String(str || ""), "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n")
    .trimEnd();
}

function wrapRawBase64(b64: string): string {
  return String(b64 || "")
    .replace(/[^A-Za-z0-9+/=]/g, "")
    .replace(/.{1,76}/g, "$&\r\n")
    .trimEnd();
}

export function isSmtpConfigured(cfg: Partial<MailConfig> | null | undefined): boolean {
  return Boolean(cfg && cfg.enabled && cfg.smtpHost && cfg.smtpUser && cfg.smtpPass);
}

export interface EmailAttachment {
  filename: string;
  contentType: string;
  base64Data: string;
  cid?: string;
}

export function sendEmailSmtp(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  config: MailConfig;
  attachments?: EmailAttachment[];
}): Promise<{ sent: boolean; reason?: string }> {
  return new Promise((resolve) => {
    const cfg = params.config;
    if (!cfg.enabled || !cfg.smtpHost || !cfg.smtpUser || !cfg.smtpPass) {
      return resolve({ sent: false, reason: "SMTP_NOT_CONFIGURED" });
    }

    const host = String(cfg.smtpHost).trim();
    const port = Number(cfg.smtpPort) || 465;
    const user = String(cfg.smtpUser).trim();
    const pass = String(cfg.smtpPass).replace(/\s+/g, "");
    const fromName = cfg.fromName || "JKHub Cloud Gaming";
    const useStartTls = port === 587;

    let done = false;
    let activeSocket: net.Socket | tls.TLSSocket | null = null;
    const finish = (res: { sent: boolean; reason?: string }) => {
      if (done) return;
      done = true;
      try {
        activeSocket?.end();
      } catch {
        // ignore
      }
      resolve(res);
    };

    const altBoundary = "jkhub_alt_" + crypto.randomBytes(8).toString("hex");
    const relBoundary = "jkhub_rel_" + crypto.randomBytes(8).toString("hex");
    const msgId = `<${crypto.randomBytes(12).toString("hex")}@jkhub.duckdns.org>`;
    const validAtt = Array.isArray(params.attachments)
      ? params.attachments.filter((a) => a && a.base64Data && a.contentType)
      : [];

    const altBodyLines = [
      `--${altBoundary}`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64(params.text || ""),
      `--${altBoundary}`,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64(params.html || params.text || ""),
      `--${altBoundary}--`,
    ];

    let bodySection: string[];
    let topContentType: string;
    if (validAtt.length > 0) {
      topContentType = `multipart/related; boundary="${relBoundary}"`;
      const parts = [
        `--${relBoundary}`,
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        ``,
        ...altBodyLines,
      ];
      for (const att of validAtt) {
        const fname = String(att.filename || "slip.jpg").replace(/["\r\n]/g, "");
        parts.push(
          `--${relBoundary}`,
          `Content-Type: ${att.contentType}; name="${fname}"`,
          `Content-Transfer-Encoding: base64`,
          ...(att.cid ? [`Content-ID: <${att.cid}>`] : []),
          `Content-Disposition: ${att.cid ? "inline" : "attachment"}; filename="${fname}"`,
          ``,
          wrapRawBase64(att.base64Data)
        );
      }
      parts.push(`--${relBoundary}--`);
      bodySection = parts;
    } else {
      topContentType = `multipart/alternative; boundary="${altBoundary}"`;
      bodySection = altBodyLines;
    }

    const mimeMsg = [
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${msgId}`,
      `From: ${encodeMimeWord(fromName)} <${user}>`,
      `To: <${params.to}>`,
      `Subject: ${encodeMimeWord(params.subject)}`,
      `MIME-Version: 1.0`,
      `Content-Type: ${topContentType}`,
      ``,
      ...bodySection,
      `.`,
    ].join("\r\n");

    const authSteps: Array<{ expect: number; send: string; upgradeTls?: boolean }> = [
      { expect: 250, send: `AUTH LOGIN` },
      { expect: 334, send: Buffer.from(user, "utf8").toString("base64") },
      { expect: 334, send: Buffer.from(pass, "utf8").toString("base64") },
      { expect: 235, send: `MAIL FROM:<${user}>` },
      { expect: 250, send: `RCPT TO:<${params.to}>` },
      { expect: 250, send: `DATA` },
      { expect: 354, send: mimeMsg },
      { expect: 250, send: `QUIT` },
    ];

    const steps = useStartTls
      ? [
          { expect: 220, send: `EHLO jkhub.duckdns.org` },
          { expect: 250, send: `STARTTLS`, upgradeTls: true },
          { expect: 220, send: `EHLO jkhub.duckdns.org` },
          ...authSteps,
        ]
      : [{ expect: 220, send: `EHLO jkhub.duckdns.org` }, ...authSteps];

    let stepIdx = 0;
    let buf = "";

    function attachHandlers(sock: net.Socket | tls.TLSSocket) {
      activeSocket = sock;
      sock.setTimeout(12000);
      sock.on("timeout", () => finish({ sent: false, reason: "SMTP_TIMEOUT" }));
      sock.on("error", (err) => finish({ sent: false, reason: err.message }));
      sock.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        const lines = buf.split("\r\n");
        buf = lines.pop() || "";

        for (const line of lines) {
          if (!line || line.length < 3) continue;
          const code = parseInt(line.slice(0, 3), 10);
          if (line[3] === "-") continue;
          const step = steps[stepIdx];
          if (!step) return finish({ sent: true });
          if (code !== step.expect) {
            return finish({ sent: false, reason: `SMTP ${code}: ${line}` });
          }
          sock.write(step.send + "\r\n");
          stepIdx += 1;
          if (step.upgradeTls) {
            sock.removeAllListeners("data");
            const tlsSock = tls.connect({ socket: sock, servername: host });
            attachHandlers(tlsSock);
            return;
          }
          if (step.send === "QUIT") {
            return finish({ sent: true });
          }
        }
      });
    }

    if (useStartTls) {
      attachHandlers(net.connect({ host, port }));
    } else {
      attachHandlers(tls.connect({ host, port, servername: host }));
    }
  });
}

export async function sendOtpEmail(
  mailConfig: MailConfig,
  toEmail: string,
  displayName: string,
  code: string,
  purpose: "register" | "login" | "reset",
  shopName = "JKHub Cloud Gaming"
) {
  const actionText =
    purpose === "register"
      ? "ยืนยันการสมัครสมาชิก"
      : purpose === "reset"
      ? "รีเซ็ตรหัสผ่านบัญชีสมาชิก"
      : "ยืนยันการเข้าสู่ระบบ (2FA)";
  const subject = `[${shopName}] รหัส OTP ของคุณคือ ${code}`;
  const text = `สวัสดีคุณ ${displayName}\n\nรหัส OTP สำหรับ${actionText}ของคุณคือ: ${code}\n(รหัสมีอายุ 10 นาที ห้ามแชร์รหัสนี้ให้ผู้อื่น)\n\n${shopName}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:24px;background:#0c1220;color:#f3f7ff;border-radius:16px;border:1px solid #263554;">
      <div style="font-size:18px;font-weight:800;margin-bottom:6px;">${shopName}</div>
      <div style="font-size:14px;color:#94a3b8;margin-bottom:18px;">สวัสดีคุณ ${displayName} — รหัสสำหรับ${actionText}</div>
      <div style="background:#151f36;border:1px solid #3b82f6;border-radius:12px;padding:18px;text-align:center;font-size:32px;font-weight:800;letter-spacing:8px;color:#60a5fa;font-variant-numeric:tabular-nums;">${code}</div>
      <div style="font-size:12px;color:#94a3b8;margin-top:16px;line-height:1.5;">รหัสนี้มีอายุ 10 นาที หากคุณไม่ได้ทำรายการนี้ กรุณาเพิกเฉยต่ออีเมลนี้</div>
    </div>`;
  return sendEmailSmtp({ to: toEmail, subject, text, html, config: mailConfig });
}
