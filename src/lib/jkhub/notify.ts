import { sendEmailSmtp, isSmtpConfigured } from "./smtp";
import { formatHourRangesLabel } from "./time";
import type { MailConfig, NotifyConfig } from "./types";

export interface SlipAlertInfo {
  bookingId: string;
  playerName: string;
  email?: string;
  contact?: string;
  date: string;
  hours: number[];
  hoursCount: number;
  amount: number;
  slipDataUrl?: string | null;
  hostOnline?: boolean;
  shopName?: string;
}

const ADMIN_PANEL_URL = "https://jkhub.duckdns.org/schedule?admin=1";

function escapeHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseDataUrlImage(dataUrl: string | null | undefined) {
  if (typeof dataUrl !== "string") return null;
  const m = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase();
  const ext =
    mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : mime === "image/gif" ? "gif" : "jpg";
  const base64Data = m[2];
  return { mime, ext, base64Data, buffer: Buffer.from(base64Data, "base64") };
}

async function sendAdminEmailChannel(
  info: SlipAlertInfo,
  cfg: NotifyConfig,
  mailCfg: MailConfig
) {
  const targetEmail = String(cfg.adminEmail || mailCfg.smtpUser || "").trim();
  if (!cfg.emailEnabled) return { sent: false, reason: "DISABLED" };
  if (!isSmtpConfigured(mailCfg)) return { sent: false, reason: "SMTP_NOT_CONFIGURED" };
  if (!targetEmail) return { sent: false, reason: "NO_ADMIN_EMAIL" };

  const shop = info.shopName || "JKHub Cloud Gaming";
  const timeText = formatHourRangesLabel(info.hours);
  const slipImg = parseDataUrlImage(info.slipDataUrl);
  const pcText = info.hostOnline
    ? "🟢 เปิดเครื่องเกมอยู่แล้ว (พร้อมเล่น)"
    : "🌙 ปิดเครื่องเกมอยู่ (อย่าลืมเปิดคอมก่อนถึงเวลา!)";

  const subject = `[${shop}] 🔔 ลูกค้าจองคิว ฿${info.amount}: ${info.playerName}`;
  const text =
    `มีรายการจองคิว & โอนเงินเข้าใหม่ รอแอดมินตรวจสอบ!\n\n` +
    `ลูกค้า: ${info.playerName}${info.email ? ` (${info.email})` : ""}\n` +
    `วันที่: ${info.date}\n` +
    `ช่วงเวลา (${info.hoursCount} ชม.): ${timeText}\n` +
    `ยอดชำระ: ฿${info.amount}\n` +
    `สถานะคอมเกม: ${pcText}\n` +
    `สลิป: ${slipImg ? "แนบรูปสลิปมาในอีเมลนี้แล้ว" : "ไม่ได้แนบรูปสลิป (เช็กแอปธนาคาร)"}\n\n` +
    `กดอนุมัติจากมือถือ (ได้ 24 ชม. แม้ปิดคอม): ${ADMIN_PANEL_URL}`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:22px;background:#0c1220;color:#f3f7ff;border-radius:16px;border:1px solid #263554;">
      <div style="font-size:13px;font-weight:700;color:#fbbf24;letter-spacing:0.04em;margin-bottom:4px;">🔔 PAYMENT SLIP ALERT · ${escapeHtml(shop)} (Cloud 24/7)</div>
      <div style="font-size:20px;font-weight:800;color:#ffffff;margin-bottom:14px;">ลูกค้าโอนเงิน ฿${Number(info.amount || 0)} รอตรวจสอบ!</div>
      <div style="padding:14px 16px;border-radius:12px;background:#141e33;border:1px solid #29395a;font-size:14px;line-height:1.75;">
        <div><strong>ผู้จอง:</strong> ${escapeHtml(info.playerName)} ${info.email ? `(${escapeHtml(info.email)})` : ""}</div>
        ${info.contact ? `<div><strong>เบอร์โทร:</strong> ${escapeHtml(info.contact)}</div>` : ""}
        <div><strong>วันที่:</strong> ${escapeHtml(info.date)}</div>
        <div><strong>เวลา (${info.hoursCount} ชม.):</strong> <span style="color:#34d399;font-weight:700;">${escapeHtml(timeText)}</span></div>
        <div><strong>ยอดเงิน:</strong> <span style="color:#fbbf24;font-weight:800;">฿${Number(info.amount || 0)}</span></div>
        <div><strong>สถานะคอมเกม:</strong> <span style="color:${info.hostOnline ? "#34d399" : "#fde68a"};font-weight:700;">${pcText}</span></div>
        <div><strong>รหัสจอง:</strong> ${escapeHtml(info.bookingId)}</div>
      </div>
      ${
        slipImg
          ? `<div style="margin:16px 0;text-align:center;">
               <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;">ภาพสลิปโอนเงินที่ลูกค้าแนบ:</div>
               <img src="cid:slipimg" alt="Payment Slip" style="max-width:100%;max-height:420px;border-radius:12px;border:1px solid #334155;">
             </div>`
          : `<div style="margin:14px 0;padding:10px 12px;border-radius:10px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);color:#fcd34d;font-size:13px;">ลูกค้ายังไม่ได้แนบไฟล์สลิป — กรุณาเช็กยอดเข้าในแอปธนาคาร</div>`
      }
      <div style="text-align:center;margin-top:16px;">
        <a href="${ADMIN_PANEL_URL}" style="display:inline-block;padding:13px 24px;background:#10b981;color:#022c22;font-weight:800;font-size:15px;text-decoration:none;border-radius:12px;">เปิดหน้า Admin กดอนุมัติ (24 ชม.) ↗</a>
      </div>
    </div>
  `;

  return sendEmailSmtp({
    to: targetEmail,
    subject,
    text,
    html,
    config: mailCfg,
    attachments: slipImg
      ? [
          {
            filename: `slip-${info.bookingId || "img"}.${slipImg.ext}`,
            contentType: slipImg.mime,
            base64Data: slipImg.base64Data,
            cid: "slipimg",
          },
        ]
      : [],
  });
}

async function sendNtfyChannel(info: SlipAlertInfo, cfg: NotifyConfig) {
  const topic = String(cfg.ntfyTopic || "").trim();
  if (!cfg.ntfyEnabled) return { sent: false, reason: "DISABLED" };
  if (!topic) return { sent: false, reason: "NO_TOPIC" };
  const serverBase = String(cfg.ntfyServer || "https://ntfy.sh").replace(/\/+$/, "");
  const timeText = formatHourRangesLabel(info.hours);
  const slipImg = parseDataUrlImage(info.slipDataUrl);
  const pcNote = info.hostOnline ? "PC เปิดอยู่" : "⚠️ PC ปิดอยู่ (อย่าลืมเปิดก่อนเวลา)";

  const payload = {
    topic,
    title: `🚨 ลูกค้าจองคิว ฿${info.amount} (${info.playerName})`,
    message: `รอบ: ${info.date} เวลา ${timeText}\n${pcNote}\n${slipImg ? "แนบรูปสลิปแล้ว • แตะเพื่อกดอนุมัติ" : "ไม่ได้แนบรูปสลิป • เช็กยอดแล้วกดอนุมัติ"}\nรหัส: ${info.bookingId}`,
    priority: 5,
    tags: ["rotating_light", "moneybag", "loud_sound"],
    click: ADMIN_PANEL_URL,
    actions: [
      { action: "view", label: "เปิดหน้า Admin อนุมัติ", url: ADMIN_PANEL_URL, clear: true },
    ],
  };

  try {
    const r1 = await fetch(serverBase, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });

    if (r1.ok && slipImg) {
      await fetch(`${serverBase}/${encodeURIComponent(topic)}`, {
        method: "PUT",
        headers: {
          "Content-Type": slipImg.mime,
          Filename: `slip-${info.bookingId || "photo"}.${slipImg.ext}`,
          Title: `Slip: ${Number(info.amount || 0)} THB`,
          Priority: "4",
          Click: ADMIN_PANEL_URL,
        },
        body: new Uint8Array(slipImg.buffer),
      });
    }

    return { sent: r1.ok, reason: r1.ok ? "OK" : `NTFY_HTTP_${r1.status}` };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "NTFY_ERROR" };
  }
}

async function sendTelegramChannel(info: SlipAlertInfo, cfg: NotifyConfig) {
  const token = String(cfg.telegramBotToken || "").trim();
  const chatId = String(cfg.telegramChatId || "").trim();
  if (!cfg.telegramEnabled) return { sent: false, reason: "DISABLED" };
  if (!token || !chatId) return { sent: false, reason: "MISSING_TOKEN_OR_CHAT_ID" };

  const timeText = formatHourRangesLabel(info.hours);
  const slipImg = parseDataUrlImage(info.slipDataUrl);
  const caption =
    `🚨 <b>ลูกค้าจองคิวรอตรวจสลิป!</b>\n` +
    `👤 ผู้จอง: <b>${escapeHtml(info.playerName)}</b>${info.email ? ` (${escapeHtml(info.email)})` : ""}\n` +
    `📅 วันที่: ${escapeHtml(info.date)}\n` +
    `🕒 เวลา (${info.hoursCount} ชม.): <b>${escapeHtml(timeText)}</b>\n` +
    `💰 ยอดเงิน: <b>฿${Number(info.amount || 0)}</b>\n` +
    `🖥 คอมเกม: ${info.hostOnline ? "เปิดอยู่แล้ว" : "ปิดอยู่ (อย่าลืมเปิดก่อนเวลา)"}\n` +
    `👉 <a href="${ADMIN_PANEL_URL}">กดเพื่อเปิดหน้า Admin อนุมัติ (24 ชม.)</a>`;

  try {
    if (slipImg) {
      const form = new FormData();
      form.append("chat_id", chatId);
      form.append("caption", caption);
      form.append("parse_mode", "HTML");
      form.append(
        "photo",
        new Blob([new Uint8Array(slipImg.buffer)], { type: slipImg.mime }),
        `slip.${slipImg.ext}`
      );
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendPhoto`, {
        method: "POST",
        body: form,
      });
      return { sent: res.ok, reason: res.ok ? "OK" : `TG_${res.status}` };
    }

    const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ chat_id: chatId, text: caption, parse_mode: "HTML" }),
    });
    return { sent: res.ok, reason: res.ok ? "OK" : `TG_${res.status}` };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "TG_ERROR" };
  }
}

async function sendDiscordChannel(info: SlipAlertInfo, cfg: NotifyConfig) {
  const webhook = String(cfg.discordWebhookUrl || "").trim();
  if (!cfg.discordEnabled) return { sent: false, reason: "DISABLED" };
  if (!/^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//i.test(webhook)) {
    return { sent: false, reason: "INVALID_WEBHOOK_URL" };
  }

  const timeText = formatHourRangesLabel(info.hours);
  const slipImg = parseDataUrlImage(info.slipDataUrl);
  const embed: Record<string, unknown> = {
    title: `🚨 ลูกค้าจองคิว ฿${info.amount} รอตรวจสอบสลิป!`,
    url: ADMIN_PANEL_URL,
    color: 16098851,
    fields: [
      { name: "ผู้จอง", value: `${info.playerName}${info.email ? ` (${info.email})` : ""}`, inline: true },
      { name: "ยอดชำระ", value: `฿${info.amount}`, inline: true },
      { name: "วัน / เวลา", value: `${info.date} • ${timeText} (${info.hoursCount} ชม.)`, inline: false },
      { name: "คอมเกม", value: info.hostOnline ? "🟢 เปิดอยู่แล้ว" : "🌙 ปิดอยู่ (อย่าลืมเปิดก่อนเวลา)", inline: false },
    ],
    footer: { text: `Booking ID: ${info.bookingId}` },
    timestamp: new Date().toISOString(),
  };
  if (slipImg) embed.image = { url: `attachment://slip.${slipImg.ext}` };

  try {
    const form = new FormData();
    form.append(
      "payload_json",
      JSON.stringify({
        content: "@here มีลูกค้าจองคิว/ส่งสลิปใหม่ กรุณาตรวจสอบและกดอนุมัติ!",
        embeds: [embed],
      })
    );
    if (slipImg) {
      form.append(
        "files[0]",
        new Blob([new Uint8Array(slipImg.buffer)], { type: slipImg.mime }),
        `slip.${slipImg.ext}`
      );
    }
    const res = await fetch(webhook, { method: "POST", body: form });
    return { sent: res.ok, reason: res.ok ? "OK" : `DISCORD_${res.status}` };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "DISCORD_ERROR" };
  }
}

export async function notifyAdminNewSlipAll(
  info: SlipAlertInfo,
  cfg: NotifyConfig,
  mailCfg: MailConfig,
  onlyChannel?: string
) {
  const tasks: Record<string, Promise<{ sent: boolean; reason?: string }>> = {};
  if (!onlyChannel || onlyChannel === "all" || onlyChannel === "email") {
    tasks.email = sendAdminEmailChannel(info, cfg, mailCfg);
  }
  if (!onlyChannel || onlyChannel === "all" || onlyChannel === "ntfy") {
    tasks.ntfy = sendNtfyChannel(info, cfg);
  }
  if (!onlyChannel || onlyChannel === "all" || onlyChannel === "telegram") {
    tasks.telegram = sendTelegramChannel(info, cfg);
  }
  if (!onlyChannel || onlyChannel === "all" || onlyChannel === "discord") {
    tasks.discord = sendDiscordChannel(info, cfg);
  }

  const keys = Object.keys(tasks);
  const settled = await Promise.all(
    keys.map((k) => tasks[k].catch((e: Error) => ({ sent: false, reason: e.message })))
  );
  const summary: Record<string, { sent: boolean; reason?: string }> = {};
  keys.forEach((k, i) => {
    summary[k] = settled[i];
  });
  return summary;
}

const SCHEDULE_URL = "https://jkhub.duckdns.org/schedule";

export async function sendCustomerBookingStatusEmail(params: {
  toEmail: string;
  displayName: string;
  bookingId: string;
  date: string;
  hours: number[];
  amount: number;
  discountAmount?: number;
  couponCode?: string | null;
  status: "APPROVED" | "REJECTED" | "ASSIGNED";
  hostOnline?: boolean;
  shopName?: string;
  mailCfg: MailConfig;
}) {
  const to = String(params.toEmail || "").trim();
  if (!to || !isSmtpConfigured(params.mailCfg)) {
    return { sent: false, reason: !to ? "NO_EMAIL" : "SMTP_NOT_CONFIGURED" };
  }
  const shop = params.shopName || "JKHub Cloud Gaming";
  const timeText = formatHourRangesLabel(params.hours);

  if (params.status === "REJECTED") {
    const subject = `[${shop}] ❌ การจองคิวของคุณไม่ผ่านการอนุมัติ (${params.date})`;
    const text =
      `สวัสดีคุณ ${params.displayName}\n\n` +
      `รายการจองคิวรอบวันที่ ${params.date} เวลา ${timeText} (ยอด ฿${params.amount}) ไม่ผ่านการตรวจสอบสลิป\n` +
      `หากโอนเงินแล้วแต่ระบบปฏิเสธ กรุณาติดต่อแอดมินทาง Facebook พร้อมแนบสลิปอีกครั้ง\n\n` +
      `ตรวจสอบตารางคิว: ${SCHEDULE_URL}`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:500px;margin:0 auto;padding:22px;background:#0c1220;color:#f3f7ff;border-radius:16px;border:1px solid #3f1d2b;">
        <div style="font-size:13px;font-weight:700;color:#fb7185;margin-bottom:4px;">${escapeHtml(shop)}</div>
        <div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:12px;">❌ รายการจองคิวไม่ผ่านการตรวจสอบ</div>
        <div style="padding:14px 16px;border-radius:12px;background:#1a1525;border:1px solid #4c1d30;font-size:14px;line-height:1.7;">
          <div><strong>ผู้จอง:</strong> ${escapeHtml(params.displayName)}</div>
          <div><strong>วันที่:</strong> ${escapeHtml(params.date)}</div>
          <div><strong>ช่วงเวลา:</strong> ${escapeHtml(timeText)}</div>
          <div><strong>ยอดเงิน:</strong> ฿${Number(params.amount || 0)}</div>
          <div><strong>รหัสจอง:</strong> ${escapeHtml(params.bookingId)}</div>
        </div>
        <p style="font-size:13px;color:#cbd5e1;line-height:1.6;">หากคุณโอนเงินแล้วแต่ถูกปฏิเสธ กรุณาทักแชท Facebook แอดมินพร้อมส่งสลิปเพื่อตรวจสอบอีกครั้งครับ</p>
        <div style="text-align:center;margin-top:16px;">
          <a href="${SCHEDULE_URL}" style="display:inline-block;padding:12px 22px;background:#3b82f6;color:#fff;font-weight:700;text-decoration:none;border-radius:12px;">เปิดตารางจองคิว ↗</a>
        </div>
      </div>`;
    return sendEmailSmtp({ to, subject, text, html, config: params.mailCfg });
  }

  const isAssigned = params.status === "ASSIGNED";
  const subject = `[${shop}] ✅ อนุมัติคิวแล้ว! พร้อมเล่นรอบ ${params.date} (${timeText})`;
  const pcNote = params.hostOnline
    ? "🟢 เครื่องเกมพร้อมเล่นแล้ว"
    : "🌙 หากยังไม่ถึงเวลา แอดมินจะเปิดเครื่องให้ก่อนถึงคิว 10 นาที";
  const couponLine =
    params.couponCode && Number(params.discountAmount || 0) > 0
      ? `\nส่วนลดคูปอง ${params.couponCode}: -฿${params.discountAmount}`
      : "";
  const text =
    `สวัสดีคุณ ${params.displayName}\n\n` +
    `${isAssigned ? "แอดมินลงคิวและยืนยันให้คุณเรียบร้อยแล้ว!" : "แอดมินตรวจสอบสลิปและอนุมัติคิวของคุณเรียบร้อยแล้ว!"}\n` +
    `วันที่: ${params.date}\n` +
    `ช่วงเวลา (${params.hours.length} ชม.): ${timeText}\n` +
    `ยอดชำระ: ฿${params.amount}${couponLine}\n` +
    `สถานะเครื่อง: ${pcNote}\n\n` +
    `ถึงเวลาแล้วกดเข้าเล่นได้ที่: ${SCHEDULE_URL}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:500px;margin:0 auto;padding:22px;background:#0c1220;color:#f3f7ff;border-radius:16px;border:1px solid #164e3f;">
      <div style="font-size:13px;font-weight:700;color:#34d399;margin-bottom:4px;">✅ BOOKING CONFIRMED · ${escapeHtml(shop)}</div>
      <div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:12px;">${isAssigned ? "แอดมินยืนยันคิวให้คุณแล้ว!" : "อนุมัติสลิปเรียบร้อย พร้อมเล่น!"}</div>
      <div style="padding:14px 16px;border-radius:12px;background:#101f2d;border:1px solid #1d4e42;font-size:14px;line-height:1.75;">
        <div><strong>ผู้จอง:</strong> ${escapeHtml(params.displayName)}</div>
        <div><strong>วันที่:</strong> ${escapeHtml(params.date)}</div>
        <div><strong>ช่วงเวลา (${params.hours.length} ชม.):</strong> <span style="color:#34d399;font-weight:700;">${escapeHtml(timeText)}</span></div>
        <div><strong>ยอดชำระ:</strong> <span style="color:#fbbf24;font-weight:700;">฿${Number(params.amount || 0)}</span>${
          params.couponCode && Number(params.discountAmount || 0) > 0
            ? ` <span style="color:#6ee7b7;font-size:12px;">(คูปอง ${escapeHtml(params.couponCode)} ลด ฿${params.discountAmount})</span>`
            : ""
        }</div>
        <div><strong>สถานะเครื่อง:</strong> ${pcNote}</div>
        <div><strong>รหัสจอง:</strong> ${escapeHtml(params.bookingId)}</div>
      </div>
      <div style="text-align:center;margin-top:16px;">
        <a href="${SCHEDULE_URL}" style="display:inline-block;padding:13px 24px;background:#10b981;color:#022c22;font-weight:800;font-size:15px;text-decoration:none;border-radius:12px;">ไปหน้าตารางคิว &amp; เข้าเล่นเกม ↗</a>
      </div>
    </div>`;
  return sendEmailSmtp({ to, subject, text, html, config: params.mailCfg });
}

export async function sendCustomerReminder10mEmail(params: {
  toEmail: string;
  displayName: string;
  date: string;
  hour: number;
  shopName?: string;
  mailCfg: MailConfig;
}) {
  const to = String(params.toEmail || "").trim();
  if (!to || !isSmtpConfigured(params.mailCfg)) return { sent: false, reason: "SKIP" };
  const shop = params.shopName || "JKHub Cloud Gaming";
  const timeText = formatHourRangesLabel([params.hour]);
  const subject = `[${shop}] ⏰ อีก 10 นาทีจะถึงคิวเล่นเกมของคุณแล้ว! (${timeText})`;
  const text =
    `สวัสดีคุณ ${params.displayName}\n\n` +
    `แจ้งเตือน: อีกประมาณ 10 นาทีจะถึงเวลาจองของคุณ (${params.date} เวลา ${timeText})\n` +
    `กดเตรียมเข้าห้องเล่นได้ที่: ${SCHEDULE_URL}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:22px;background:#0c1220;color:#f3f7ff;border-radius:16px;border:1px solid #1e3a5f;">
      <div style="font-size:13px;font-weight:700;color:#38bdf8;margin-bottom:4px;">⏰ UPCOMING SESSION · ${escapeHtml(shop)}</div>
      <div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:10px;">อีก 10 นาทีจะถึงคิวของคุณแล้ว!</div>
      <p style="font-size:14px;color:#cbd5e1;line-height:1.65;">รอบวันที่ <strong>${escapeHtml(params.date)}</strong> เวลา <strong style="color:#34d399;">${escapeHtml(timeText)}</strong><br>เตรียมเปิดเบราว์เซอร์ (และ JoyKeyHub หากเล่นบนคอม) รอได้เลยครับ</p>
      <div style="text-align:center;margin-top:16px;">
        <a href="${SCHEDULE_URL}" style="display:inline-block;padding:12px 24px;background:#22d3ee;color:#082f49;font-weight:800;text-decoration:none;border-radius:12px;">เปิดหน้าเข้าเล่นเกม ↗</a>
      </div>
    </div>`;
  return sendEmailSmtp({ to, subject, text, html, config: params.mailCfg });
}

export async function sendAdminUpcomingReminderAll(params: {
  bookingId: string;
  playerName: string;
  email?: string;
  date: string;
  hour: number;
  hostOnline: boolean;
  shopName?: string;
  notifyCfg: NotifyConfig;
  mailCfg: MailConfig;
}) {
  const timeText = formatHourRangesLabel([params.hour]);
  const shop = params.shopName || "JKHub Cloud Gaming";
  const pcAlert = params.hostOnline
    ? "🟢 คอมเกมเปิดอยู่แล้ว (พร้อมเล่น)"
    : "🚨 คอมเกมยังปิดอยู่! รีบเปิดคอมก่อนลูกค้าเข้าเล่น";
  const tasks: Promise<unknown>[] = [];

  if (params.notifyCfg.ntfyEnabled && params.notifyCfg.ntfyTopic) {
    const serverBase = String(params.notifyCfg.ntfyServer || "https://ntfy.sh").replace(/\/+$/, "");
    tasks.push(
      fetch(serverBase, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          topic: params.notifyCfg.ntfyTopic,
          title: `⏰ อีก 10 นาทีถึงคิว ${params.playerName} (${timeText})`,
          message: `${pcAlert}\nวันที่: ${params.date}\nรหัสจอง: ${params.bookingId}`,
          priority: params.hostOnline ? 4 : 5,
          tags: params.hostOnline ? ["alarm_clock", "white_check_mark"] : ["rotating_light", "alarm_clock", "computer"],
          click: ADMIN_PANEL_URL,
        }),
      }).catch(() => {})
    );
  }

  const targetEmail = String(params.notifyCfg.adminEmail || params.mailCfg.smtpUser || "").trim();
  if (params.notifyCfg.emailEnabled && isSmtpConfigured(params.mailCfg) && targetEmail) {
    tasks.push(
      sendEmailSmtp({
        to: targetEmail,
        subject: `[${shop}] ⏰ อีก 10 นาทีถึงคิว ${params.playerName} (${params.hostOnline ? "PC เปิดอยู่" : "รีบเปิด PC!"})`,
        text: `แจ้งเตือนแอดมิน: อีก ~10 นาทีถึงคิวคุณ ${params.playerName} (${params.date} ${timeText})\n${pcAlert}\n\nเปิดหน้าแอดมิน: ${ADMIN_PANEL_URL}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:22px;background:#0c1220;color:#f3f7ff;border-radius:16px;border:1px solid #f59e0b;">
          <div style="font-size:13px;font-weight:700;color:#fbbf24;">⏰ ADMIN T-10M REMINDER</div>
          <div style="font-size:19px;font-weight:800;margin:6px 0 12px;">อีก 10 นาทีถึงคิวคุณ ${escapeHtml(params.playerName)}</div>
          <div style="padding:12px 14px;border-radius:12px;background:#141e33;font-size:14px;line-height:1.7;">
            <div><strong>รอบ:</strong> ${escapeHtml(params.date)} เวลา <strong style="color:#34d399;">${escapeHtml(timeText)}</strong></div>
            <div><strong>สถานะ PC:</strong> <strong style="color:${params.hostOnline ? "#34d399" : "#fb7185"};">${pcAlert}</strong></div>
          </div>
          <div style="text-align:center;margin-top:14px;"><a href="${ADMIN_PANEL_URL}" style="display:inline-block;padding:11px 20px;background:#fbbf24;color:#1f1603;font-weight:800;text-decoration:none;border-radius:10px;">เปิดหน้า Admin ↗</a></div>
        </div>`,
        config: params.mailCfg,
      }).catch(() => {})
    );
  }

  if (params.notifyCfg.telegramEnabled && params.notifyCfg.telegramBotToken && params.notifyCfg.telegramChatId) {
    tasks.push(
      fetch(`https://api.telegram.org/bot${encodeURIComponent(params.notifyCfg.telegramBotToken)}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          chat_id: params.notifyCfg.telegramChatId,
          parse_mode: "HTML",
          text: `⏰ <b>อีก 10 นาทีถึงคิวคุณ ${escapeHtml(params.playerName)}!</b>\n📅 ${escapeHtml(params.date)} · ${escapeHtml(timeText)}\n${pcAlert}`,
        }),
      }).catch(() => {})
    );
  }

  if (params.notifyCfg.discordEnabled && /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//i.test(params.notifyCfg.discordWebhookUrl || "")) {
    tasks.push(
      fetch(params.notifyCfg.discordWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          content: `${params.hostOnline ? "" : "@here "}⏰ อีก 10 นาทีถึงคิวคุณ **${params.playerName}** (${params.date} ${timeText}) — ${pcAlert}`,
        }),
      }).catch(() => {})
    );
  }

  await Promise.allSettled(tasks);
}
