/* ==========================================================================
   JKHub Cloud Gaming — Production-Grade 24h Timetable, Email OTP 2FA,
   Pre-Session T-10m Reminders, PromptPay QR & Admin Force-Kick Dashboard
   ========================================================================== */
(function () {
  "use strict";

  if (window.__JKHUB_LOBBY_LOADED__) return;
  window.__JKHUB_LOBBY_LOADED__ = true;

  const TICKET_KEY = "jkhub_ticket_id_v1";
  const IS_CLOUD_MODE =
    window.__JKHUB_CLOUD_MODE__ === true ||
    /(^|\.)jkhub\.duckdns\.org$/i.test(window.location.hostname) ||
    /vercel\.app$/i.test(window.location.hostname);
  const HOME_URL = IS_CLOUD_MODE ? "/home" : "/home.html";
  const SCHEDULE_URL = IS_CLOUD_MODE ? "/schedule" : "/";
  const JOYKEYHUB_URL = IS_CLOUD_MODE ? "/joykeyhub" : "/joykeyhub.html";

  function calculatePackagePrice(hoursCount, basePricePerHour) {
    const n = Math.max(0, Math.floor(Number(hoursCount) || 0));
    const base = Math.max(0, Number(basePricePerHour) || 0);
    if (base <= 0 || n === 0) {
      return { hours: n, total: 0, effectiveRate: 0, regularTotal: 0, savings: 0, bonusFreeHours: 0, tierLabel: "" };
    }
    const regularTotal = n * base;
    let total = regularTotal;
    let tierLabel = "";
    if (n >= 10) {
      total = n * Math.min(base, 30);
      tierLabel = "แพ็กคุ้มที่สุด ฿30/ชม.";
    } else if (n >= 6) {
      total = Math.min(n * Math.min(base, 35), Math.min(base, 30) * 10);
      tierLabel = "แพ็กประหยัด ฿35/ชม.";
    }
    const savings = Math.max(0, regularTotal - total);
    const effectiveRate = Math.round((total / n) * 10) / 10;
    const bonusFreeHours = Math.floor(n / 10);
    return { hours: n, total, effectiveRate, regularTotal, savings, bonusFreeHours, tierLabel };
  }

  function getAvailableDates() {
    if (state.data && Array.isArray(state.data.dates) && state.data.dates.length) {
      return state.data.dates;
    }
    const baseMs = serverNow();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(baseMs + 7 * 3600 * 1000 + i * 86400 * 1000);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    });
  }

  function getThaiWeekdayShort(dateStr) {
    const [y, m, day] = String(dateStr || "").split("-").map(Number);
    if (!y || !m || !day) return "";
    const names = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
    return names[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] || "";
  }

  function formatDateLabel(dateStr) {
    if (!state.data) return formatThaiDate(dateStr);
    if (dateStr === state.data.today) return "วันนี้";
    if (dateStr === state.data.tomorrow) return "พรุ่งนี้";
    return `${getThaiWeekdayShort(dateStr)} ${formatThaiDate(dateStr)}`;
  }

  function getNextDateStr(dateStr) {
    const [y, m, day] = String(dateStr || "").split("-").map(Number);
    if (!y || !m || !day) return state.data?.tomorrow || dateStr;
    const next = new Date(Date.UTC(y, m - 1, day + 1));
    return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
  }

  async function redeemFreeHourSlot(dateStr, hour) {
    if (!state.member) {
      showToast("กรุณาเข้าสู่ระบบสมาชิกก่อนใช้สิทธิ์ชั่วโมงฟรี", 3500);
      openMemberAuthModal("login");
      return;
    }
    if (!confirm(`ยืนยันใช้สิทธิ์เล่นฟรี 1 ชั่วโมง ในช่วง ${formatDateLabel(dateStr)} ${formatHourRange(hour)}? (เข้าเล่นได้ทันที ไม่ต้องรออนุมัติ)`)) {
      return;
    }
    const r = await api("/redeem-free-hour", {
      method: "POST",
      body: JSON.stringify({ date: dateStr, hour, ticketId: myTicketId }),
    });
    if (!r.ok) {
      showToast(r.data?.message || "ใช้สิทธิ์ชั่วโมงฟรีไม่สำเร็จ", 4200);
      return;
    }
    state.selectedHours = [];
    closeModal();
    applyState(r.data.state);
    updateCheckoutBar();
    playChime();
    showToast(`🎁 ใช้สิทธิ์เล่นฟรี 1 ชม. สำเร็จ! (${formatHourRange(hour)}) — เข้าเล่นได้เลยทันที`, 5200);
  }

  function formatThaiDateTime(ts) {
    if (!ts) return "—";
    const d = new Date(ts + 7 * 3600 * 1000);
    const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear() + 543} · ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} น.`;
  }

  function getOrCreateTicketId() {
    let id = null;
    try { id = localStorage.getItem(TICKET_KEY); } catch (_) {}
    if (!id || id.length < 8) {
      const arr = new Uint8Array(12);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(arr);
      else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
      id = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
      try { localStorage.setItem(TICKET_KEY, id); } catch (_) {}
    }
    return id;
  }

  const myTicketId = getOrCreateTicketId();

  function loadSeenSet(storageKey) {
    try {
      const arr = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return new Set(Array.isArray(arr) ? arr.slice(-150) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveSeenSet(storageKey, setObj) {
    try {
      const arr = Array.from(setObj).slice(-150);
      localStorage.setItem(storageKey, JSON.stringify(arr));
    } catch (_) {}
  }

  const SEEN_PENDING_KEY = "jkhub_admin_seen_pending_v1";
  const SEEN_CONFIRMED_KEY = "jkhub_admin_seen_confirmed_v1";

  const state = {
    isAdmin: false,
    adminUser: null,
    member: null,
    data: null,
    selectedDate: null,
    selectedHours: [],
    sseConnected: false,
    classicMode: false,
    clockOffsetMs: 0,
    lastMySlotConfirmed: false,
    pendingSlipDataUrl: null,
    reminderBanner: null, // { message, date, hour }
    afterAuthAction: null,
    adminSoundEnabled: (() => { try { return localStorage.getItem("jkhub_admin_sound") !== "0"; } catch (_) { return true; } })(),
    seenPendingIds: loadSeenSet(SEEN_PENDING_KEY),
    seenConfirmedIds: loadSeenSet(SEEN_CONFIRMED_KEY),
    pendingAudioReplay: null,
    pendingTrackerInitialized: false,
    es: null,
  };

  let rootEl, contentEl, returnBarEl, checkoutBarEl, toastEl, modalHostEl, alarmBarEl;
  let toastTimer = null;
  let sharedAudioCtx = null;
  let alarmStopTimer = null;
  let alarmRepeatTimer = null;
  let alarmSpeechTimers = [];
  let alarmNodes = [];
  let isAlarmRinging = false;

  function unlockAdminAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!sharedAudioCtx) sharedAudioCtx = new AC();
      if (sharedAudioCtx.state === "suspended") {
        sharedAudioCtx.resume().then(() => {
          if (state.pendingAudioReplay && state.isAdmin) {
            const info = state.pendingAudioReplay;
            state.pendingAudioReplay = null;
            playAdminSlipAlertSound(info.playerName, info.amount, 8000, info.detailText);
          }
        }).catch(() => {});
      }
    } catch (_) {}
  }

  function showAlarmBar(msg) {
    if (!alarmBarEl) {
      alarmBarEl = document.createElement("div");
      alarmBarEl.id = "jk-alarm-bar";
      alarmBarEl.style.cssText = [
        "position:fixed",
        "top:78px",
        "left:50%",
        "transform:translateX(-50%)",
        "z-index:9900",
        "display:flex",
        "align-items:center",
        "gap:12px",
        "flex-wrap:wrap",
        "justify-content:center",
        "max-width:min(680px,calc(100vw - 24px))",
        "padding:12px 18px",
        "border-radius:14px",
        "background:linear-gradient(135deg,#b45309,#dc2626)",
        "border:2px solid #fde68a",
        "color:#fff",
        "font-weight:800",
        "font-size:14px",
        "box-shadow:0 12px 36px rgba(220,38,38,0.55)",
      ].join(";");
      document.body.appendChild(alarmBarEl);
    }
    alarmBarEl.innerHTML = `
      <span>🚨 ${esc(msg || "มีลูกค้าจองคิว/ส่งสลิปใหม่!")}</span>
      <div style="display:flex;gap:8px;align-items:center;">
        <button id="jk-alarm-view-btn" type="button" style="cursor:pointer;border:1px solid rgba(255,255,255,0.55);background:rgba(0,0,0,0.28);color:#fff;font-weight:700;font-size:13px;padding:6px 12px;border-radius:10px;">👀 ดูคิว</button>
        <button id="jk-alarm-stop-btn" type="button" style="cursor:pointer;border:1px solid #fff;background:#0f172a;color:#fde68a;font-weight:700;font-size:13px;padding:6px 14px;border-radius:10px;">🔇 หยุดเสียงเตือน</button>
      </div>
    `;
    alarmBarEl.style.display = "flex";
    const stopBtn = document.getElementById("jk-alarm-stop-btn");
    if (stopBtn) stopBtn.onclick = stopAdminAlertSound;
    const viewBtn = document.getElementById("jk-alarm-view-btn");
    if (viewBtn) {
      viewBtn.onclick = () => {
        const el = document.querySelector(".jk-pending-list") || document.querySelector(".jk-admin-box");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
        stopAdminAlertSound();
      };
    }
  }

  function hideAlarmBar() {
    if (alarmBarEl) alarmBarEl.style.display = "none";
  }

  function stopAdminAlertSound() {
    isAlarmRinging = false;
    if (alarmStopTimer) { clearTimeout(alarmStopTimer); alarmStopTimer = null; }
    if (alarmRepeatTimer) { clearInterval(alarmRepeatTimer); alarmRepeatTimer = null; }
    while (alarmSpeechTimers.length) {
      try { clearTimeout(alarmSpeechTimers.pop()); } catch (_) {}
    }
    while (alarmNodes.length) {
      try {
        const n = alarmNodes.pop();
        if (n && typeof n.stop === "function") n.stop();
        if (n && typeof n.disconnect === "function") n.disconnect();
      } catch (_) {}
    }
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (_) {}
    hideAlarmBar();
  }

  function fireSingleAlarmBurst(ctx, dest) {
    // Urgent bright dual-harmonic bell/cash-register burst (~1.05s per burst)
    const pattern = [
      { f: 987.77, t: 0.0, d: 0.22 },
      { f: 1318.51, t: 0.14, d: 0.24 },
      { f: 1567.98, t: 0.28, d: 0.28 },
      { f: 1318.51, t: 0.50, d: 0.20 },
      { f: 1760.0, t: 0.64, d: 0.38 },
    ];
    const now = ctx.currentTime;
    pattern.forEach(({ f, t, d }) => {
      try {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const g = ctx.createGain();
        osc1.type = "triangle";
        osc2.type = "sawtooth";
        osc1.frequency.setValueAtTime(f, now + t);
        osc2.frequency.setValueAtTime(f * 2, now + t);
        g.gain.setValueAtTime(0.001, now + t);
        g.gain.linearRampToValueAtTime(0.55, now + t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + t + d);
        const subGain = ctx.createGain();
        subGain.gain.value = 0.22;
        osc1.connect(g);
        osc2.connect(subGain);
        subGain.connect(g);
        g.connect(dest);
        osc1.start(now + t);
        osc2.start(now + t);
        osc1.stop(now + t + d + 0.03);
        osc2.stop(now + t + d + 0.03);
        alarmNodes.push(osc1, osc2, g, subGain);
      } catch (_) {}
    });
  }

  function showToast(msg, ms) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms || 3400);
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function playChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = sharedAudioCtx || new AC();
      sharedAudioCtx = ctx;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      [523.25, 659.25, 783.99].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.11);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.11 + 0.35);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.11);
        osc.stop(ctx.currentTime + i * 0.11 + 0.36);
      });
    } catch (_) {}
  }

  function playAdminSlipAlertSound(playerName, amount, durationMs, detailText) {
    if (!state.adminSoundEnabled) return;
    const totalMs = Math.max(5000, Math.min(12000, Number(durationMs) || 7500));
    stopAdminAlertSound();
    isAlarmRinging = true;
    showAlarmBar(
      detailText || (playerName
        ? `ลูกค้าจองคิวใหม่! ${playerName} · ยอด ฿${Number(amount || 0)}`
        : "มีลูกค้าจองคิว/ส่งสลิปใหม่!")
    );

    try {
      if ("vibrate" in navigator) {
        navigator.vibrate([450, 150, 450, 150, 600, 150, 450]);
      }
    } catch (_) {}

    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        const ctx = sharedAudioCtx || new AC();
        sharedAudioCtx = ctx;
        if (ctx.state === "suspended") {
          state.pendingAudioReplay = { playerName, amount, detailText };
          ctx.resume().then(() => { state.pendingAudioReplay = null; }).catch(() => {});
        }
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, ctx.currentTime);
        comp.knee.setValueAtTime(12, ctx.currentTime);
        comp.ratio.setValueAtTime(8, ctx.currentTime);
        comp.attack.setValueAtTime(0.005, ctx.currentTime);
        comp.release.setValueAtTime(0.15, ctx.currentTime);
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.92, ctx.currentTime);
        comp.connect(master);
        master.connect(ctx.destination);
        alarmNodes.push(comp, master);

        // Fire immediately, then repeat every 1.25s for the full 7.5s window
        fireSingleAlarmBurst(ctx, comp);
        alarmRepeatTimer = setInterval(() => {
          if (!isAlarmRinging) return;
          if (ctx.state === "suspended") ctx.resume().catch(() => {});
          fireSingleAlarmBurst(ctx, comp);
        }, 1250);
      }
    } catch (_) {}

    try {
      if ("speechSynthesis" in window && playerName) {
        const speakOnce = () => {
          if (!isAlarmRinging) return;
          try {
            window.speechSynthesis.cancel();
            const msg = `แจ้งเตือน มีลูกค้าจองคิวและส่งสลิปใหม่ คุณ${playerName} ยอด ${Number(amount || 0)} บาท กรุณาตรวจสอบสลิปค่ะ`;
            const utt = new SpeechSynthesisUtterance(msg);
            utt.lang = "th-TH";
            utt.volume = 1.0;
            utt.rate = 0.98;
            const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
            const thVoice = voices.find((v) => /th[-_]?TH/i.test(v.lang));
            if (thVoice) utt.voice = thVoice;
            window.speechSynthesis.speak(utt);
          } catch (_) {}
        };
        alarmSpeechTimers.push(setTimeout(speakOnce, 600));
        alarmSpeechTimers.push(setTimeout(speakOnce, 4300));
      }
    } catch (_) {}

    alarmStopTimer = setTimeout(() => {
      stopAdminAlertSound();
    }, totalMs);
  }

  function triggerAdminNewSlipNotification(info, isConfirmedInstant) {
    if (!state.isAdmin) return;
    const dateText = info.date ? formatDateLabel(info.date) : "";
    const hoursText = Array.isArray(info.hours) ? info.hours.map(formatHourRange).join(", ") : "";
    const isFreeCredit = info.paymentMethod === "FREE_CREDIT";
    const headline = isConfirmedInstant
      ? (isFreeCredit
          ? `🎁 ใช้สิทธิ์ฟรี! ${info.playerName || "สมาชิก"} (${dateText} ${hoursText})`
          : `✅ คิวใหม่ยืนยันแล้ว! ${info.playerName || "สมาชิก"} (${dateText} ${hoursText}) · ฿${info.amount || 0}`)
      : `🔔 ลูกค้าจองคิวใหม่! ${info.playerName || "สมาชิก"} (${dateText} ${hoursText}) · ฿${info.amount || 0}`;

    playAdminSlipAlertSound(info.playerName, info.amount, 8000, headline);
    showToast(headline, 10000);
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        const n = new Notification(
          isConfirmedInstant ? "🎁 JKHub: มีคิวใหม่เข้าเล่น!" : "🚨 JKHub: ลูกค้าจองคิวรอตรวจสลิป!",
          {
            body: `${info.playerName || "สมาชิก"} • ${dateText} ${hoursText} • ฿${info.amount || 0}`,
            tag: "jkhub-booking-" + (info.bookingId || Date.now()),
            requireInteraction: true,
            vibrate: [400, 150, 400, 150, 600],
          }
        );
        n.onclick = () => { try { window.focus(); } catch (_) {} n.close(); };
      } catch (_) {}
    }
  }

  function serverNow() {
    return Date.now() + state.clockOffsetMs;
  }

  function getBangkokParts() {
    const d = new Date(serverNow() + 7 * 3600 * 1000);
    return {
      dateStr: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`,
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
    };
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  function formatThaiDate(dateStr) {
    if (!dateStr) return "";
    const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    const [, m, d] = dateStr.split("-").map(Number);
    return `${d} ${months[(m || 1) - 1]}`;
  }

  function formatHourRange(h) {
    return `${pad2(h)}:00–${pad2((h + 1) % 24)}:00`;
  }

  function formatMsHms(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
  }

  function slotEndEpochMs(dateStr, hour) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return Date.UTC(y, m - 1, d, hour + 1 - 7, 0, 0, 0);
  }

  /* ------------------------------------------------------------------------
     API Calls
     ------------------------------------------------------------------------ */
  async function api(path, opts) {
    const res = await fetch("/api/jkhub" + path, Object.assign({
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    }, opts || {}));
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  // Admin session is strictly verified server-side via isolated jkAdminSession cookie (/api/jkhub/state)

  async function syncCatalogFromMoonlight(silent) {
    if (!state.isAdmin) return;
    try {
      const res = await fetch("/api/hosts", { credentials: "include" });
      if (res.status === 401 || res.status === 403) {
        if (!silent) {
          showToast("เซสชัน Moonlight หมดอายุหลังรีสตาร์ทเครื่อง — กด 'ออกจากระบบแอดมิน' แล้วล็อคอินแอดมินใหม่อีกครั้งเพื่อซิงค์เกมครับ", 5500);
        }
        return;
      }
      if (!res.ok || !res.body) {
        if (!silent) showToast(`ซิงค์เกมไม่สำเร็จ (HTTP ${res.status}) — กรุณาตรวจสอบว่าเปิด Sunshine อยู่`, 4500);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      const hostsMap = new Map();
      while (true) {
        const { done, value } = await reader.read();
        if (value) buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            const obj = JSON.parse(line);
            if (Array.isArray(obj.hosts)) obj.hosts.forEach((h) => hostsMap.set(h.host_id, Object.assign({}, hostsMap.get(h.host_id), h)));
            else if (obj.host_id != null) hostsMap.set(obj.host_id, Object.assign({}, hostsMap.get(obj.host_id), obj));
          } catch (_) {}
        }
        if (done) break;
      }
      const hosts = Array.from(hostsMap.values()).map((h) => ({ hostId: h.host_id, name: h.name || "Gaming PC" }));
      const games = [];
      for (const h of hosts) {
        try {
          const ar = await fetch(`/api/apps?host_id=${encodeURIComponent(h.hostId)}`, { credentials: "include" });
          if (ar.ok) {
            const ad = await ar.json();
            for (const a of (ad.apps || [])) {
              games.push({ hostId: h.hostId, appId: a.app_id, title: a.title, hostName: h.name });
            }
          }
        } catch (_) {}
      }
      const def = games.find((g) => !/desktop/i.test(g.title)) || games[0] || null;
      await api("/admin/sync-catalog", {
        method: "POST",
        body: JSON.stringify({
          hosts,
          games,
          defaultHostId: def ? def.hostId : null,
          defaultAppId: def ? def.appId : null,
          defaultGameTitle: def ? def.title : "GTA VI",
        }),
      });
      await fetchFullState();
      if (!silent) {
        showToast(games.length > 0 ? `ซิงค์เกมสำเร็จ: ${games.map((g) => g.title).join(", ")}` : "ยังไม่พบ Host ใน Moonlight กรุณากด 'จัดการโฮสต์ (Classic)' แล้วเพิ่ม 127.0.0.1");
      }
    } catch (_) {
      if (!silent) showToast("ซิงค์รายชื่อเกมไม่สำเร็จ");
    }
  }

  async function fetchFullState() {
    const r = await api("/state");
    if (r.ok) applyState(r.data, false);
  }

  function applyState(snap, isPublicBroadcast) {
    if (!snap) return;
    if (typeof snap.serverTime === "number") state.clockOffsetMs = snap.serverTime - Date.now();
    if (!isPublicBroadcast) {
      state.isAdmin = !!snap.isAdmin;
      state.adminUser = snap.adminUsername ? { name: snap.adminUsername } : null;
      if ("member" in snap) state.member = snap.member;
    }
    state.data = snap;
    const validDates = Array.isArray(snap.dates) && snap.dates.length ? snap.dates : [snap.today, snap.tomorrow];
    if (!state.selectedDate || !validDates.includes(state.selectedDate)) {
      state.selectedDate = snap.today;
    }

    const myWin = getMyCurrentWindow();
    const isConfNow = !!myWin;
    if (isConfNow && !state.lastMySlotConfirmed) {
      playChime();
      showToast("อนุมัติเรียบร้อย! กดปุ่ม 'เข้าเล่นเกมเลย' ได้ทันที!", 5000);
    }
    state.lastMySlotConfirmed = isConfNow;

    const dayMap = (snap.bookings && snap.bookings[state.selectedDate]) || {};
    state.selectedHours = state.selectedHours.filter((h) => !dayMap[String(h)]);

    if (state.isAdmin && !isPublicBroadcast) {
      const curPendings = getPendingBookingsForAdmin();
      let newPendingTriggered = false;
      for (const p of curPendings) {
        if (!state.seenPendingIds.has(p.bookingId)) {
          state.seenPendingIds.add(p.bookingId);
          saveSeenSet(SEEN_PENDING_KEY, state.seenPendingIds);
          if (!newPendingTriggered) {
            newPendingTriggered = true;
            triggerAdminNewSlipNotification(p, false);
          }
        }
      }
      // Also alert IMMEDIATELY on brand-new customer CONFIRMED bookings (e.g. Free-Hour Credit or autoApprove!)
      const curConfirmed = getConfirmedBookingsForAdmin();
      const nowMs = serverNow();
      for (const c of curConfirmed) {
        if (state.seenConfirmedIds.has(c.bookingId)) continue;
        const isFresh = c.createdAt && (nowMs - Number(c.createdAt)) < 15 * 60 * 1000;
        const isAdminManual = String(c.ticketId || "").startsWith("adm_");
        state.seenConfirmedIds.add(c.bookingId);
        saveSeenSet(SEEN_CONFIRMED_KEY, state.seenConfirmedIds);
        if (isFresh && !isAdminManual && !newPendingTriggered) {
          newPendingTriggered = true;
          triggerAdminNewSlipNotification(c, true);
        }
      }
      state.pendingTrackerInitialized = true;
    } else if (!state.isAdmin) {
      state.pendingTrackerInitialized = false;
    }

    render();
    updateCheckoutBar();
  }

  let cloudPollTimer = null;
  function connectSSE() {
    if (IS_CLOUD_MODE) {
      if (cloudPollTimer) { clearInterval(cloudPollTimer); cloudPollTimer = null; }
      state.sseConnected = true;
      cloudPollTimer = setInterval(() => {
        if (document.visibilityState === "visible") fetchFullState();
      }, 3000);
      if (!window.__JKHUB_VIS_BOUND__) {
        window.__JKHUB_VIS_BOUND__ = true;
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") fetchFullState();
        });
        window.addEventListener("focus", () => fetchFullState());
      }
      return;
    }
    try {
      if (state.es) {
        try { state.es.close(); } catch (_) {}
        state.es = null;
      }
      const es = new EventSource(`/api/jkhub/events?ticketId=${encodeURIComponent(myTicketId)}`);
      state.es = es;
      es.addEventListener("open", () => { state.sseConnected = true; render(); });
      es.addEventListener("state", (e) => {
        try {
          if (state.isAdmin) fetchFullState();
          else applyState(JSON.parse(e.data), true);
        } catch (_) {}
      });
      es.addEventListener("admin_new_slip", (e) => {
        try {
          const info = JSON.parse(e.data);
          if (state.isAdmin && info && info.bookingId && !state.seenPendingIds.has(info.bookingId)) {
            state.seenPendingIds.add(info.bookingId);
            state.pendingTrackerInitialized = true;
            triggerAdminNewSlipNotification(info);
          }
          if (state.isAdmin) fetchFullState();
        } catch (_) {}
      });
      es.addEventListener("reminder", (e) => {
        try {
          const rem = JSON.parse(e.data);
          state.reminderBanner = rem;
          playChime();
          showToast("⏰ " + rem.message, 6000);
          if ("Notification" in window && Notification.permission === "granted") {
            try { new Notification("JKHub Cloud Gaming", { body: rem.message }); } catch (_) {}
          }
          render();
        } catch (_) {}
      });
      es.addEventListener("error", () => { state.sseConnected = false; render(); });
    } catch (_) {}
  }

  /* ------------------------------------------------------------------------
     Ownership & Slot Queries
     ------------------------------------------------------------------------ */
  function getSlot(dateStr, hour) {
    return (state.data && state.data.bookings && state.data.bookings[dateStr] && state.data.bookings[dateStr][String(hour)]) || null;
  }

  function isSlotMine(slot) {
    if (!slot) return false;
    if (state.member && slot.memberId && slot.memberId === state.member.id) return true;
    if (slot.ticketId && slot.ticketId === myTicketId) return true;
    return false;
  }

  // Finds consecutive hours owned by current member/ticket starting right now
  function getMyCurrentWindow() {
    if (!state.data) return null;
    const b = getBangkokParts();
    const cur = getSlot(b.dateStr, b.hour);
    if (!isSlotMine(cur) || (cur.status !== "CONFIRMED" && cur.status !== "PLAYING")) return null;

    let d = b.dateStr, h = b.hour, endMs = slotEndEpochMs(d, h), endHour = (h + 1) % 24, count = 1;
    for (let step = 1; step <= 12; step++) {
      let nh = h + 1, nd = d;
      if (nh >= 24) { nh = 0; nd = getNextDateStr(d); }
      const next = getSlot(nd, nh);
      if (isSlotMine(next) && (next.status === "CONFIRMED" || next.status === "PLAYING")) {
        d = nd; h = nh; endMs = slotEndEpochMs(d, h); endHour = (h + 1) % 24; count++;
      } else break;
    }
    return { slot: cur, startHour: b.hour, endHour, count, endMs };
  }

  function getMyUpcomingBookings() {
    if (!state.data || !state.data.bookings) return [];
    const b = getBangkokParts();
    const out = [];
    for (const d of getAvailableDates()) {
      const dayMap = state.data.bookings[d] || {};
      for (let h = 0; h < 24; h++) {
        if (d === b.dateStr && h < b.hour) continue;
        const s = dayMap[String(h)];
        if (isSlotMine(s)) out.push(s);
      }
    }
    return out;
  }

  function findNextFreeSlot() {
    if (!state.data) return null;
    const b = getBangkokParts();
    for (const d of getAvailableDates()) {
      const startH = d === b.dateStr ? b.hour : 0;
      for (let h = startH; h < 24; h++) {
        if (!getSlot(d, h)) return { date: d, hour: h };
      }
    }
    return null;
  }

  function getDayStats(dateStr) {
    const b = getBangkokParts();
    let free = 0, booked = 0, pending = 0;
    for (let h = 0; h < 24; h++) {
      if (dateStr === b.dateStr && h < b.hour) continue;
      const s = getSlot(dateStr, h);
      if (!s) free++;
      else if (s.status === "PENDING") pending++;
      else booked++;
    }
    return { free, booked, pending };
  }

  function getPendingBookingsForAdmin() {
    if (!state.data || !state.data.bookings) return [];
    const byId = new Map();
    for (const d of getAvailableDates()) {
      const dayMap = state.data.bookings[d] || {};
      for (let h = 0; h < 24; h++) {
        const s = dayMap[String(h)];
        if (s && s.status === "PENDING") {
          if (!byId.has(s.bookingId)) {
            byId.set(s.bookingId, { ...s, hours: [h] });
          } else {
            const grp = byId.get(s.bookingId);
            grp.hours.push(h);
            if (!grp.slipDataUrl && s.slipDataUrl) grp.slipDataUrl = s.slipDataUrl;
          }
        }
      }
    }
    return Array.from(byId.values());
  }

  function getConfirmedBookingsForAdmin() {
    if (!state.data || !state.data.bookings) return [];
    const byId = new Map();
    for (const d of getAvailableDates()) {
      const dayMap = state.data.bookings[d] || {};
      for (let h = 0; h < 24; h++) {
        const s = dayMap[String(h)];
        if (s && (s.status === "CONFIRMED" || s.status === "PLAYING")) {
          if (!byId.has(s.bookingId)) {
            byId.set(s.bookingId, { ...s, hours: [h] });
          } else {
            byId.get(s.bookingId).hours.push(h);
          }
        }
      }
    }
    return Array.from(byId.values());
  }

  /* ------------------------------------------------------------------------
     Enter Stream
     ------------------------------------------------------------------------ */
  async function enterStreamNow() {
    const cat = state.data?.catalog || {};
    showToast("กำลังเตรียมห้องสตรีมเกม...", 2000);
    const r = await api("/enter-stream", {
      method: "POST",
      body: JSON.stringify({
        ticketId: myTicketId,
        hostId: cat.defaultHostId,
        appId: cat.defaultAppId,
        gameTitle: cat.defaultGameTitle || "GTA VI",
      }),
    });
    if (!r.ok) return showToast(r.data?.message || "ไม่สามารถเข้าห้องได้ในขณะนี้", 4500);
    window.location.href = r.data.redirectUrl || r.data.streamUrl;
  }

  /* ------------------------------------------------------------------------
     Member Auth Modal (Login + Register + Email OTP 2FA + Forgot Password)
     ------------------------------------------------------------------------ */
  function openMemberAuthModal(initialTab, onSuccessCb, prefillEmail) {
    state.afterAuthAction = typeof onSuccessCb === "function" ? onSuccessCb : null;
    let activeTab = initialTab === "register" ? "register" : "login";
    let rememberedEmail = prefillEmail || "";

    function renderAuthStep() {
      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-auth-bg">
          <div class="jk-modal">
            <div class="jk-modal-head">
              <div class="jk-modal-title">${activeTab === "register" ? "สมัครสมาชิก JKHub (ยืนยัน OTP ทางอีเมล)" : "เข้าสู่ระบบสมาชิก (Email OTP 2FA)"}</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>

            <div class="jk-tabs">
              <button class="jk-tab-btn ${activeTab === "login" ? "active" : ""}" data-auth-tab="login" type="button">เข้าสู่ระบบ</button>
              <button class="jk-tab-btn ${activeTab === "register" ? "active" : ""}" data-auth-tab="register" type="button">สมัครสมาชิกใหม่</button>
            </div>

            ${activeTab === "register" ? `
              <form id="jk-reg-form">
                <div class="jk-field">
                  <label>ชื่อเล่น หรือ ชื่อ Facebook (Display Name) *</label>
                  <input id="jk-r-name" type="text" maxlength="32" required placeholder="เช่น อาร์ต / Art Gaming">
                </div>
                <div class="jk-field">
                  <label>อีเมล (สำหรับรับรหัส OTP และแจ้งเตือนก่อนถึงคิว) *</label>
                  <input id="jk-r-email" type="email" autocomplete="email" required placeholder="example@gmail.com">
                </div>
                <div class="jk-field">
                  <label>เบอร์โทรศัพท์ (ไม่บังคับ / เผื่อแอดมินติดต่อ)</label>
                  <input id="jk-r-phone" type="tel" maxlength="20" placeholder="08x-xxx-xxxx">
                </div>
                <div class="jk-field">
                  <label>รหัสผ่าน (อย่างน้อย 6 ตัวอักษร) *</label>
                  <input id="jk-r-pass" type="password" minlength="6" autocomplete="new-password" required placeholder="ตั้งรหัสผ่านของคุณ">
                </div>
                <button id="jk-reg-submit" type="submit" class="jk-btn-primary" style="width:100%;">รับรหัส OTP 6 หลักทางอีเมล →</button>
              </form>
            ` : `
              <form id="jk-log-form">
                <div class="jk-field">
                  <label>อีเมล (หรือเบอร์โทรศัพท์ที่สมัครไว้) *</label>
                  <input id="jk-l-email" type="text" autocomplete="username" required placeholder="example@gmail.com" value="${esc(rememberedEmail)}">
                </div>
                <div class="jk-field">
                  <label>รหัสผ่าน *</label>
                  <input id="jk-l-pass" type="password" autocomplete="current-password" required placeholder="กรอกรหัสผ่าน">
                </div>
                <div class="jk-forgot-row">
                  <button id="jk-forgot-link" class="jk-link-btn" type="button">ลืมรหัสผ่าน?</button>
                </div>
                <button id="jk-log-submit" type="submit" class="jk-btn-primary" style="width:100%;">ขอรหัส OTP ยืนยันเข้าสู่ระบบ →</button>
              </form>
            `}
          </div>
        </div>
      `;

      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-auth-bg").addEventListener("click", (e) => { if (e.target.id === "jk-auth-bg") closeModal(); });
      modalHostEl.querySelectorAll("[data-auth-tab]").forEach((b) => {
        b.addEventListener("click", () => { activeTab = b.getAttribute("data-auth-tab"); renderAuthStep(); });
      });

      const forgotLink = document.getElementById("jk-forgot-link");
      if (forgotLink) {
        forgotLink.addEventListener("click", () => {
          const typed = document.getElementById("jk-l-email")?.value?.trim() || rememberedEmail;
          renderForgotEmailStep(typed);
        });
      }

      const regForm = document.getElementById("jk-reg-form");
      if (regForm) {
        regForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const btn = document.getElementById("jk-reg-submit");
          btn.disabled = true; btn.textContent = "กำลังส่งรหัส OTP...";
          const r = await api("/auth/register", {
            method: "POST",
            body: JSON.stringify({
              displayName: document.getElementById("jk-r-name").value.trim(),
              email: document.getElementById("jk-r-email").value.trim(),
              phone: document.getElementById("jk-r-phone").value.trim(),
              password: document.getElementById("jk-r-pass").value,
            }),
          });
          if (!r.ok) {
            showToast(r.data?.message || "สมัครไม่สำเร็จ", 4500);
            btn.disabled = false; btn.textContent = "รับรหัส OTP 6 หลักทางอีเมล →";
            return;
          }
          renderOtpVerifyStep(r.data);
        });
      }

      const logForm = document.getElementById("jk-log-form");
      if (logForm) {
        logForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const btn = document.getElementById("jk-log-submit");
          btn.disabled = true; btn.textContent = "กำลังตรวจสอบและส่ง OTP...";
          const r = await api("/auth/login", {
            method: "POST",
            body: JSON.stringify({
              email: document.getElementById("jk-l-email").value.trim(),
              password: document.getElementById("jk-l-pass").value,
            }),
          });
          if (!r.ok) {
            showToast(r.data?.message || "เข้าสู่ระบบไม่สำเร็จ", 4500);
            btn.disabled = false; btn.textContent = "ขอรหัส OTP ยืนยันเข้าสู่ระบบ →";
            return;
          }
          renderOtpVerifyStep(r.data);
        });
      }
    }

    // FORGOT PASSWORD STEP 1: Enter registered email
    function renderForgotEmailStep(prefill) {
      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-fp-bg">
          <div class="jk-modal">
            <div class="jk-modal-head">
              <div class="jk-modal-title">ลืมรหัสผ่าน (รีเซ็ตด้วย Email OTP)</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>
            <p style="font-size:13px;color:var(--jk-text-2);margin:0 0 14px;line-height:1.55;">
              กรอกอีเมลที่ใช้สมัครสมาชิก ระบบจะส่งรหัส OTP 6 หลักไปให้ยืนยันเพื่อตั้งรหัสผ่านใหม่ครับ
            </p>
            <form id="jk-fp-form">
              <div class="jk-field">
                <label>อีเมลที่สมัครสมาชิกไว้ *</label>
                <input id="jk-fp-email" type="email" autocomplete="email" required placeholder="example@gmail.com" value="${esc(prefill || "")}">
              </div>
              <button id="jk-fp-submit" type="submit" class="jk-btn-primary" style="width:100%;">ส่งรหัส OTP ไปที่อีเมล →</button>
            </form>
            <div style="margin-top:12px;">
              <button id="jk-fp-back" class="jk-btn" type="button">← กลับหน้าเข้าสู่ระบบ</button>
            </div>
          </div>
        </div>
      `;
      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-fp-bg").addEventListener("click", (e) => { if (e.target.id === "jk-fp-bg") closeModal(); });
      document.getElementById("jk-fp-back").addEventListener("click", renderAuthStep);

      document.getElementById("jk-fp-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const emailVal = document.getElementById("jk-fp-email").value.trim();
        const btn = document.getElementById("jk-fp-submit");
        btn.disabled = true; btn.textContent = "กำลังส่งรหัส OTP...";
        const r = await api("/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email: emailVal }),
        });
        if (!r.ok) {
          showToast(r.data?.message || "ไม่พบบัญชีที่ใช้อีเมลนี้", 4500);
          btn.disabled = false; btn.textContent = "ส่งรหัส OTP ไปที่อีเมล →";
          return;
        }
        renderResetOtpStep(r.data);
      });
    }

    // FORGOT PASSWORD STEP 2: Enter 6-digit OTP from email
    function renderResetOtpStep(otpInfo) {
      let currentDevOtp = otpInfo.devOtp || null;
      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-fp-otp-bg">
          <div class="jk-modal">
            <div class="jk-modal-head">
              <div class="jk-modal-title">ยืนยัน OTP เพื่อตั้งรหัสผ่านใหม่</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>
            <p style="font-size:13px;color:var(--jk-text-2);margin:0 0 14px;line-height:1.5;">
              ${esc(otpInfo.message)}<br>
              <span style="color:#93c5fd;font-weight:700;">${esc(otpInfo.email)}</span>
            </p>
            <div id="jk-dev-otp-slot">
              ${currentDevOtp ? `
                <div class="jk-dev-otp-box">
                  <div>${otpInfo.emailSent ? "โหมดทดสอบ (เปิดแสดง OTP บนหน้าจอไว้):" : "ยังไม่ได้กรอก Gmail + App Password (รหัสทดสอบชั่วคราว):"}</div>
                  <div class="jk-tnum" style="font-size:24px;font-weight:900;letter-spacing:6px;margin:6px 0;color:#fff;">${esc(currentDevOtp)}</div>
                  <button id="jk-autofill-otp" class="jk-btn-amber" type="button">กรอกรหัสนี้ให้อัตโนมัติ</button>
                </div>
              ` : ""}
            </div>
            <form id="jk-fp-otp-form">
              <div class="jk-field">
                <label>กรอกรหัส OTP 6 หลัก (อายุ 5 นาที)</label>
                <input id="jk-fp-otp-code" class="jk-otp-input jk-tnum" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required placeholder="••••••">
              </div>
              <button id="jk-fp-otp-submit" type="submit" class="jk-btn-play" style="width:100%;">✓ ยืนยันรหัส OTP → ตั้งรหัสผ่านใหม่</button>
            </form>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
              <button id="jk-fp-otp-back" class="jk-btn" type="button">← เปลี่ยนอีเมล</button>
              <button id="jk-fp-otp-resend" class="jk-btn" type="button">ส่งรหัส OTP ใหม่</button>
            </div>
          </div>
        </div>
      `;

      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-fp-otp-back").addEventListener("click", () => renderForgotEmailStep(otpInfo.email));

      const wireAutofill = () => {
        const af = document.getElementById("jk-autofill-otp");
        if (af && currentDevOtp) {
          af.addEventListener("click", () => { document.getElementById("jk-fp-otp-code").value = currentDevOtp; });
        }
      };
      wireAutofill();

      document.getElementById("jk-fp-otp-resend").addEventListener("click", async () => {
        const r = await api("/auth/resend-otp", { method: "POST", body: JSON.stringify({ challengeId: otpInfo.challengeId }) });
        if (!r.ok) return showToast(r.data?.message || "ส่งใหม่ไม่สำเร็จ", 4000);
        currentDevOtp = r.data.devOtp || null;
        if (currentDevOtp) {
          document.getElementById("jk-dev-otp-slot").innerHTML = `
            <div class="jk-dev-otp-box">
              <div>รหัส OTP ใหม่ (ชั่วคราว):</div>
              <div class="jk-tnum" style="font-size:24px;font-weight:900;letter-spacing:6px;margin:6px 0;color:#fff;">${esc(currentDevOtp)}</div>
              <button id="jk-autofill-otp" class="jk-btn-amber" type="button">กรอกรหัสนี้ให้อัตโนมัติ</button>
            </div>`;
          wireAutofill();
        }
        showToast(r.data.message);
      });

      document.getElementById("jk-fp-otp-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = document.getElementById("jk-fp-otp-submit");
        btn.disabled = true; btn.textContent = "กำลังตรวจสอบ OTP...";
        const r = await api("/auth/verify-reset-otp", {
          method: "POST",
          body: JSON.stringify({
            challengeId: otpInfo.challengeId,
            code: document.getElementById("jk-fp-otp-code").value,
          }),
        });
        if (!r.ok) {
          showToast(r.data?.message || "รหัส OTP ไม่ถูกต้อง", 4000);
          btn.disabled = false; btn.textContent = "✓ ยืนยันรหัส OTP → ตั้งรหัสผ่านใหม่";
          return;
        }
        renderNewPasswordStep(r.data);
      });
    }

    // FORGOT PASSWORD STEP 3: Set New Password & Save
    function renderNewPasswordStep(resetInfo) {
      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-fp-new-bg">
          <div class="jk-modal">
            <div class="jk-modal-head">
              <div class="jk-modal-title">ตั้งรหัสผ่านใหม่</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>
            <p style="font-size:13px;color:var(--jk-text-2);margin:0 0 14px;line-height:1.5;">
              ยืนยันตัวตนสำเร็จสำหรับบัญชี <strong style="color:#93c5fd;">${esc(resetInfo.email)}</strong><br>กรุณากรอกรหัสผ่านใหม่ที่ต้องการใช้งาน
            </p>
            <form id="jk-fp-new-form">
              <div class="jk-field">
                <label>รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร) *</label>
                <input id="jk-fp-pass1" type="password" minlength="6" autocomplete="new-password" required placeholder="กรอกรหัสผ่านใหม่">
              </div>
              <div class="jk-field">
                <label>ยืนยันรหัสผ่านใหม่อีกครั้ง *</label>
                <input id="jk-fp-pass2" type="password" minlength="6" autocomplete="new-password" required placeholder="กรอกรหัสผ่านใหม่อีกครั้ง">
              </div>
              <button id="jk-fp-save" type="submit" class="jk-btn-play" style="width:100%;">✓ บันทึกรหัสผ่านใหม่</button>
            </form>
          </div>
        </div>
      `;

      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-fp-new-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const p1 = document.getElementById("jk-fp-pass1").value;
        const p2 = document.getElementById("jk-fp-pass2").value;
        if (p1 !== p2) {
          showToast("รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน กรุณาตรวจสอบอีกครั้ง", 4000);
          return;
        }
        const btn = document.getElementById("jk-fp-save");
        btn.disabled = true; btn.textContent = "กำลังบันทึกรหัสผ่านใหม่...";
        const r = await api("/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({
            challengeId: resetInfo.challengeId,
            resetToken: resetInfo.resetToken,
            newPassword: p1,
          }),
        });
        if (!r.ok) {
          showToast(r.data?.message || "บันทึกรหัสผ่านใหม่ไม่สำเร็จ", 4500);
          btn.disabled = false; btn.textContent = "✓ บันทึกรหัสผ่านใหม่";
          return;
        }
        rememberedEmail = r.data.email || resetInfo.email || "";
        activeTab = "login";
        showToast("บันทึกรหัสผ่านใหม่สำเร็จ! กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่", 4500);
        renderAuthStep();
      });
    }

    function renderOtpVerifyStep(otpInfo) {
      let currentDevOtp = otpInfo.devOtp || null;
      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-otp-bg">
          <div class="jk-modal">
            <div class="jk-modal-head">
              <div class="jk-modal-title">ยืนยันรหัส OTP 6 หลัก</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>
            <p style="font-size:13px;color:var(--jk-text-2);margin:0 0 14px;line-height:1.5;">
              ${esc(otpInfo.message)}<br>
              <span style="color:#93c5fd;font-weight:700;">${esc(otpInfo.email)}</span>
            </p>
            <div id="jk-dev-otp-slot">
              ${currentDevOtp ? `
                <div class="jk-dev-otp-box">
                  <div>${otpInfo.emailSent ? "โหมดทดสอบ (เปิดแสดง OTP บนหน้าจอไว้):" : "ยังไม่ได้กรอก Gmail + App Password (รหัสทดสอบชั่วคราว):"}</div>
                  <div class="jk-tnum" style="font-size:24px;font-weight:900;letter-spacing:6px;margin:6px 0;color:#fff;">${esc(currentDevOtp)}</div>
                  <button id="jk-autofill-otp" class="jk-btn-amber" type="button">กรอกรหัสนี้ให้อัตโนมัติ</button>
                </div>
              ` : ""}
            </div>
            <form id="jk-otp-form">
              <div class="jk-field">
                <label>กรอกรหัส OTP 6 หลัก (อายุ 5 นาที)</label>
                <input id="jk-otp-code" class="jk-otp-input jk-tnum" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required placeholder="••••••">
              </div>
              <button id="jk-otp-submit" type="submit" class="jk-btn-play" style="width:100%;">✓ ยืนยันรหัส OTP</button>
            </form>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
              <button id="jk-otp-back" class="jk-btn" type="button">← ย้อนกลับ</button>
              <button id="jk-otp-resend" class="jk-btn" type="button">ส่งรหัส OTP ใหม่</button>
            </div>
          </div>
        </div>
      `;

      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-otp-back").addEventListener("click", renderAuthStep);

      const wireAutofill = () => {
        const af = document.getElementById("jk-autofill-otp");
        if (af && currentDevOtp) {
          af.addEventListener("click", () => {
            document.getElementById("jk-otp-code").value = currentDevOtp;
          });
        }
      };
      wireAutofill();

      document.getElementById("jk-otp-resend").addEventListener("click", async () => {
        const r = await api("/auth/resend-otp", { method: "POST", body: JSON.stringify({ challengeId: otpInfo.challengeId }) });
        if (!r.ok) return showToast(r.data?.message || "ส่งใหม่ไม่สำเร็จ", 4000);
        currentDevOtp = r.data.devOtp || null;
        if (currentDevOtp) {
          document.getElementById("jk-dev-otp-slot").innerHTML = `
            <div class="jk-dev-otp-box">
              <div>รหัส OTP ใหม่ (ชั่วคราว):</div>
              <div class="jk-tnum" style="font-size:24px;font-weight:900;letter-spacing:6px;margin:6px 0;color:#fff;">${esc(currentDevOtp)}</div>
              <button id="jk-autofill-otp" class="jk-btn-amber" type="button">กรอกรหัสนี้ให้อัตโนมัติ</button>
            </div>`;
          wireAutofill();
        }
        showToast(r.data.message);
      });

      document.getElementById("jk-otp-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = document.getElementById("jk-otp-submit");
        btn.disabled = true; btn.textContent = "กำลังยืนยัน...";
        const r = await api("/auth/verify-otp", {
          method: "POST",
          body: JSON.stringify({ challengeId: otpInfo.challengeId, code: document.getElementById("jk-otp-code").value }),
        });
        if (!r.ok) {
          showToast(r.data?.message || "รหัส OTP ไม่ถูกต้อง", 4000);
          btn.disabled = false; btn.textContent = "✓ ยืนยันรหัส OTP";
          return;
        }
        closeModal();
        applyState(r.data.state, false);
        showToast(`ยินดีต้อนรับคุณ ${r.data.member.displayName}!`, 3500);
        if ("Notification" in window && Notification.permission === "default") {
          try { Notification.requestPermission().catch(() => {}); } catch (_) {}
        }
        if (state.afterAuthAction) {
          const fn = state.afterAuthAction;
          state.afterAuthAction = null;
          fn();
        }
      });
    }

    renderAuthStep();
  }

  /* ------------------------------------------------------------------------
     PromptPay QR & Booking Modal
     ------------------------------------------------------------------------ */
  function buildQrSvg(payload) {
    if (!payload || typeof window.qrcode !== "function") return "";
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(payload);
      qr.make();
      return qr.createSvgTag({ scalable: true, margin: 2 });
    } catch (_) { return ""; }
  }

  function compressImageFile(file) {
    return new Promise((resolve) => {
      const renderImg = (img, cleanup) => {
        try {
          const maxDim = 900;
          let w = img.naturalWidth || img.width || 0;
          let h = img.naturalHeight || img.height || 0;
          if (!w || !h) { cleanup(); resolve(null); return; }
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const g = c.getContext("2d");
          g.fillStyle = "#ffffff";
          g.fillRect(0, 0, w, h);
          g.drawImage(img, 0, 0, w, h);
          let dataUrl = c.toDataURL("image/jpeg", 0.78);
          if (dataUrl.length > 520000) dataUrl = c.toDataURL("image/jpeg", 0.6);
          cleanup();
          resolve(dataUrl);
        } catch (_) {
          cleanup();
          resolve(null);
        }
      };

      const loadViaReader = () => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => renderImg(img, () => {});
          img.onerror = () => resolve(null);
          img.src = reader.result;
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      };

      // Prefer createObjectURL on iOS/Android to avoid memory spikes on 12MP screenshots/photos
      if (window.URL && typeof URL.createObjectURL === "function") {
        const objUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => renderImg(img, () => URL.revokeObjectURL(objUrl));
        img.onerror = () => {
          URL.revokeObjectURL(objUrl);
          loadViaReader();
        };
        img.src = objUrl;
      } else {
        loadViaReader();
      }
    });
  }

  async function openBookingQrModal(dateStr, hoursList) {
    const hours = [...hoursList].sort((a, b) => a - b);
    if (!hours.length) return;

    // Require Member Login (Email OTP 2FA) before booking so slot binds to account & enables cross-device + T-10m reminders!
    if (!state.member && !state.isAdmin) {
      showToast("กรุณาเข้าสู่ระบบหรือสมัครสมาชิก (ยืนยัน OTP) ก่อนจองคิว", 3500);
      openMemberAuthModal("login", () => openBookingQrModal(dateStr, hours));
      return;
    }

    state.pendingSlipDataUrl = null;
    let appliedCouponCode = "";
    let appliedCouponInfo = null;
    let couponMsg = "";
    let couponIsErr = false;

    async function fetchQrAndRender() {
      const qrRes = await api("/qr-preview", {
        method: "POST",
        body: JSON.stringify({ hoursCount: hours.length, couponCode: appliedCouponCode || undefined }),
      });
      const qrInfo = qrRes.data || {};
      const pricing = qrInfo.pricing || calculatePackagePrice(hours.length, state.data?.settings?.pricePerHour || 39);
      const baseAmount = Number(qrInfo.baseAmount ?? pricing.total);
      if (appliedCouponCode) {
        if (qrInfo.couponApplied) {
          appliedCouponInfo = qrInfo.couponApplied;
          couponMsg = `ใช้โค้ด ${qrInfo.couponApplied.code} ลด ฿${qrInfo.couponApplied.discountAmount}${qrInfo.couponApplied.note ? ` · ${qrInfo.couponApplied.note}` : ""}`;
          couponIsErr = false;
        } else {
          appliedCouponInfo = null;
          appliedCouponCode = "";
          couponMsg = qrInfo.couponError || "โค้ดส่วนลดไม่ถูกต้อง";
          couponIsErr = true;
        }
      }
      const svgHtml = buildQrSvg(qrInfo.payload);
      const amount = Number(qrInfo.amount ?? pricing.total);
      const timeLabels = hours.map(formatHourRange).join(", ");
      const displayName = state.member ? state.member.displayName : (state.adminUser?.name || "Admin");
      const canRedeemFree = !!(state.member && Number(state.member.freeHours || 0) >= 1 && hours.length === 1);
      const memberLoyalty = state.member ? Number(state.member.loyaltyHours || 0) : 0;
      const projectedFree = state.member && amount > 0 ? Math.floor((memberLoyalty + hours.length) / 10) : 0;
      const keepSlip = state.pendingSlipDataUrl;

      const useOhnPayFlow = Boolean(state.data?.ohnpayReady && amount > 0);
      const qrBlock =
        amount <= 0
          ? `<div class="jk-warn-strip" style="text-align:center;color:#6ee7b7;border-color:rgba(16,185,129,0.45);background:rgba(16,185,129,0.12);">ยอดสุทธิ ฿0 • กดยืนยันแล้วเข้าเล่นได้เลย!</div>`
          : useOhnPayFlow
          ? `<div class="jk-qr-card" style="text-align:left;background:linear-gradient(145deg,rgba(14,165,233,0.14),rgba(16,185,129,0.1));border:1.5px solid rgba(56,189,248,0.42);">
               <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
                 <div style="font-size:14px;font-weight:800;color:#7dd3fc;">💳 ชำระเงิน &amp; ตรวจสลิปอัตโนมัติ (OhnPay)</div>
                 <span style="padding:2px 8px;border-radius:99px;font-size:10.5px;font-weight:700;background:rgba(16,185,129,0.22);color:#6ee7b7;border:1px solid rgba(52,211,153,0.45);">${state.data?.ohnpayMode === "test" ? "SANDBOX" : "อนุมัติทันที"}</span>
               </div>
               <div style="font-size:13px;color:#e2e8f0;line-height:1.6;">
                 1. กดปุ่มด้านล่างเพื่อไปหน้าชำระเงินที่ปลอดภัยของ <strong>OhnPay</strong><br>
                 2. โอนเงินยอด <strong class="jk-tnum" style="color:#fbbf24;">฿${amount.toFixed(2)}</strong> แล้วแนบสลิป (หรือสแกน QR)<br>
                 3. เมื่อระบบตรวจสลิปตรงยอด <strong>อนุมัติคิว &amp; เข้าเล่นได้อัตโนมัติทันที</strong> ไม่ต้องรอแอดมิน!
               </div>
               <div style="font-size:11.5px;color:#94a3b8;margin-top:8px;">※ หากสลิปซ้ำ/ไม่ถูกต้องเกิน 3 ครั้ง หรือหมดเวลา ระบบจะยกเลิกคิวและคืนเวลาว่างอัตโนมัติ</div>
             </div>`
          : svgHtml
          ? `<div class="jk-qr-card">
               <div class="jk-qr-brand">THAI QR PAYMENT · พร้อมเพย์</div>
               <div class="jk-qr-svg">${svgHtml}</div>
               <div class="jk-qr-amt jk-tnum">฿${amount.toFixed(2)}</div>
               <div class="jk-qr-acc">${esc(qrInfo.promptPayName || "JKHub")} (${esc(qrInfo.promptPayId)})</div>
               <div style="font-size:11px;color:#64748b;margin-top:4px;">สแกนได้ทุกแอปธนาคาร ยอดเงินขึ้นอัตโนมัติ</div>
             </div>`
          : `<div class="jk-warn-strip">ยังไม่ได้ตั้งค่าเลขพร้อมเพย์ • แอดมินตั้งค่าได้ที่ "ตั้งค่าร้าน & อีเมล OTP"</div>`;

      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-book-modal-bg">
          <div class="jk-modal">
            <div class="jk-modal-head">
              <div class="jk-modal-title">ยืนยันการจองคิว & ชำระเงิน</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>

            <div style="padding:12px 14px;border-radius:12px;background:rgba(255,255,255,0.04);border:1px solid var(--jk-border);font-size:13.5px;line-height:1.65;margin-bottom:12px;">
              <div><strong>บัญชีผู้จอง:</strong> <span style="color:#ddd6fe;font-weight:700;">${esc(displayName)}</span> ${state.member ? `<span style="color:var(--jk-text-3);">(${esc(state.member.email)})</span>` : ""}</div>
              <div><strong>วันที่:</strong> ${formatDateLabel(dateStr)} (${formatThaiDate(dateStr)})</div>
              <div><strong>ช่วงเวลา (${hours.length} ชม.):</strong> <span class="jk-tnum" style="color:#34d399;font-weight:700;">${timeLabels}</span></div>
              <div><strong>ยอดชำระ:</strong> <span class="jk-tnum" style="color:#fbbf24;font-weight:700;font-size:16px;">฿${amount}</span>${appliedCouponInfo ? ` <span class="jk-tnum" style="text-decoration:line-through;color:#94a3b8;font-size:12.5px;">฿${baseAmount}</span> <span style="margin-left:4px;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;background:rgba(34,211,238,0.18);color:#67e8f9;border:1px solid rgba(34,211,238,0.4);">🎟 ${esc(appliedCouponInfo.code)} -฿${appliedCouponInfo.discountAmount}</span>` : ""} ${pricing.savings > 0 ? `<span class="jk-tnum" style="margin-left:4px;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;background:rgba(16,185,129,0.2);color:#6ee7b7;border:1px solid rgba(52,211,153,0.4);">${esc(pricing.tierLabel)} · ประหยัด ฿${pricing.savings}</span>` : ""}</div>
              ${projectedFree > 0 ? `<div style="margin-top:6px;padding:6px 10px;border-radius:9px;background:rgba(251,191,36,0.14);border:1px solid rgba(251,191,36,0.45);color:#fde68a;font-size:12.5px;font-weight:700;">🎁 เมื่อแอดมินอนุมัติรอบนี้ บัญชีของคุณจะได้รับสิทธิ์เล่นฟรี +${projectedFree} ชม. ทันที!</div>` : ""}
            </div>

            ${baseAmount > 0 ? `
            <div class="jk-coupon-box">
              <div style="display:flex;gap:8px;align-items:center;">
                <input id="jk-bk-coupon" type="text" value="${esc(appliedCouponCode || "")}" placeholder="🎟 กรอกโค้ดส่วนลด (เช่น NEW10)" style="flex:1;text-transform:uppercase;padding:9px 12px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.28);color:#f8fafc;font-size:13.5px;font-weight:600;outline:none;">
                ${appliedCouponInfo
                  ? `<button id="jk-bk-coupon-clear" class="jk-btn" style="white-space:nowrap;padding:9px 12px !important;font-size:12.5px !important;" type="button">ลบโค้ด</button>`
                  : `<button id="jk-bk-coupon-apply" class="jk-btn-primary" style="white-space:nowrap;padding:9px 14px !important;font-size:13px !important;" type="button">ใช้โค้ด</button>`}
              </div>
              ${couponMsg ? `<div style="margin-top:6px;font-size:12px;font-weight:600;color:${couponIsErr ? "#fda4af" : "#6ee7b7"};">${couponIsErr ? "✕ " : "✓ "}${esc(couponMsg)}</div>` : ""}
            </div>` : ""}

            ${canRedeemFree ? `
            <div style="margin-bottom:14px;padding:13px 14px;border-radius:14px;background:linear-gradient(135deg,rgba(251,191,36,0.16),rgba(244,114,182,0.12));border:1.5px solid rgba(251,191,36,0.58);">
              <div style="font-size:13.5px;font-weight:700;color:#fde68a;margin-bottom:4px;">🎁 คุณมีสิทธิ์เล่นฟรีคงเหลือ ${Number(state.member.freeHours)} ชั่วโมง!</div>
              <div style="font-size:12px;color:#fef3c7;margin-bottom:10px;">ใช้สิทธิ์สำหรับชั่วโมง ${formatHourRange(hours[0])} ได้เลยทันที โดยไม่ต้องโอนเงินและไม่ต้องรอแอดมินอนุมัติ</div>
              <button id="jk-bk-use-free" type="button" style="width:100%;padding:10px 14px;border-radius:10px;font-size:13.5px;font-weight:700;background:linear-gradient(135deg,#fbbf24,#f59e0b);color:#1f1603;border:none;cursor:pointer;">⚡ ใช้สิทธิ์เล่นฟรี 1 ชม. (เข้าเล่นได้ทันที)</button>
            </div>` : ""}

            ${qrBlock}

            ${amount > 0 && !useOhnPayFlow ? `
            <div class="jk-slip-upload ${keepSlip ? "has-slip" : ""}" id="jk-bk-slip-box">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span style="font-size:13px;font-weight:700;color:#dbeafe;">แนบรูปสลิปการโอนเงิน ${qrInfo.autoApprove ? "(ไม่บังคับ)" : "(แนะนำ)"}</span>
                <span id="jk-bk-slip-status" style="font-size:11.5px;color:${keepSlip ? "#6ee7b7" : "var(--jk-text-3)"};">${keepSlip ? "แนบแล้ว" : "ยังไม่ได้เลือกรูป"}</span>
              </div>
              <input id="jk-bk-slip" class="jk-slip-input" type="file" accept="image/*">
              <label for="jk-bk-slip" class="jk-slip-picker" id="jk-bk-slip-picker" style="${keepSlip ? "display:none;" : ""}">
                <span class="jk-slip-btn-pill">📷 เลือกรูปสลิปจากคลังรูปภาพ</span>
                <span class="jk-slip-meta">แตะเพื่อเปิดคลังรูปภาพในเครื่อง (รองรับสลิปทุกธนาคาร PNG / JPG / HEIC)</span>
              </label>
              <div id="jk-bk-slip-prev-wrap" class="jk-slip-preview-wrap ${keepSlip ? "has-img" : ""}">
                <span class="jk-slip-badge">✓ แนบรูปสลิปเรียบร้อย</span>
                <img id="jk-bk-slip-prev" class="jk-slip-preview" alt="Slip Preview" ${keepSlip ? `src="${keepSlip}"` : ""}>
                <div class="jk-slip-actions">
                  <label for="jk-bk-slip" class="jk-slip-change-btn">🔄 เปลี่ยนรูปสลิป</label>
                  <button id="jk-bk-slip-remove" class="jk-slip-remove-btn" type="button">✕ ลบรูป</button>
                </div>
              </div>
            </div>` : ""}

            <div class="jk-modal-sticky-foot">
              ${amount > 0 && !useOhnPayFlow ? `<div style="font-size:11.5px;color:#a7f3d0;text-align:center;margin-bottom:7px;font-weight:600;">โอนเงินแล้ว อย่าลืมกดปุ่มสีเขียวด้านล่างเพื่อยืนยันส่งคิว!</div>` : ""}
              <button id="jk-bk-submit" class="jk-btn-play" style="width:100%;" type="button">
                ${amount <= 0
                  ? "✅ ยืนยันจองคิวเลย (฿0)"
                  : useOhnPayFlow
                  ? `💳 ไปหน้าชำระเงิน & แนบสลิป (฿${amount})`
                  : `✅ โอนเงินแล้ว — ยืนยันการจองคิว (฿${amount})`}
              </button>
            </div>
          </div>
        </div>
      `;

      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-book-modal-bg").addEventListener("click", (e) => { if (e.target.id === "jk-book-modal-bg") closeModal(); });
      const btnUseFree = document.getElementById("jk-bk-use-free");
      if (btnUseFree) btnUseFree.addEventListener("click", () => redeemFreeHourSlot(dateStr, hours[0]));

      const btnCouponApply = document.getElementById("jk-bk-coupon-apply");
      const couponInput = document.getElementById("jk-bk-coupon");
      if (btnCouponApply && couponInput) {
        const doApply = async () => {
          const code = couponInput.value.trim().toUpperCase();
          if (!code) return showToast("กรุณากรอกรหัสโค้ดส่วนลด");
          btnCouponApply.disabled = true;
          btnCouponApply.textContent = "ตรวจ...";
          appliedCouponCode = code;
          await fetchQrAndRender();
        };
        btnCouponApply.addEventListener("click", doApply);
        couponInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doApply(); } });
      }
      const btnCouponClear = document.getElementById("jk-bk-coupon-clear");
      if (btnCouponClear) {
        btnCouponClear.addEventListener("click", async () => {
          appliedCouponCode = "";
          appliedCouponInfo = null;
          couponMsg = "";
          couponIsErr = false;
          await fetchQrAndRender();
        });
      }

      const slipInput = document.getElementById("jk-bk-slip");
      const slipBox = document.getElementById("jk-bk-slip-box");
      const slipPicker = document.getElementById("jk-bk-slip-picker");
      const slipStatus = document.getElementById("jk-bk-slip-status");
      const slipPrevWrap = document.getElementById("jk-bk-slip-prev-wrap");
      const slipPrev = document.getElementById("jk-bk-slip-prev");
      const slipRemoveBtn = document.getElementById("jk-bk-slip-remove");

      if (slipInput) {
        slipInput.addEventListener("change", async () => {
          const file = slipInput.files && slipInput.files[0];
          if (!file) return;
          if (slipStatus) slipStatus.textContent = "กำลังประมวลผลรูปสลิป...";
          const compressed = await compressImageFile(file);
          if (!compressed) {
            state.pendingSlipDataUrl = null;
            if (slipStatus) slipStatus.textContent = "อ่านไฟล์รูปไม่สำเร็จ";
            showToast("ไม่สามารถอ่านไฟล์รูปนี้ได้ กรุณาลองเลือกรูปสลิปใหม่อีกครั้ง", 3800);
            return;
          }
          state.pendingSlipDataUrl = compressed;
          if (slipPrev) slipPrev.src = compressed;
          if (slipPrevWrap) slipPrevWrap.classList.add("has-img");
          if (slipPicker) slipPicker.style.display = "none";
          if (slipBox) slipBox.classList.add("has-slip");
          if (slipStatus) {
            slipStatus.textContent = file.name ? file.name.slice(0, 26) : "แนบแล้ว";
            slipStatus.style.color = "#6ee7b7";
          }
          showToast("แนบรูปสลิปเรียบร้อย! กดปุ่มสีเขียวเพื่อยืนยันการจองคิวได้เลย", 2600);
        });
      }

      if (slipRemoveBtn) {
        slipRemoveBtn.addEventListener("click", () => {
          state.pendingSlipDataUrl = null;
          if (slipInput) slipInput.value = "";
          if (slipPrev) slipPrev.removeAttribute("src");
          if (slipPrevWrap) slipPrevWrap.classList.remove("has-img");
          if (slipPicker) slipPicker.style.display = "";
          if (slipBox) slipBox.classList.remove("has-slip");
          if (slipStatus) {
            slipStatus.textContent = "ยังไม่ได้เลือกรูป";
            slipStatus.style.color = "";
          }
        });
      }

      document.getElementById("jk-bk-submit").addEventListener("click", async () => {
        const btn = document.getElementById("jk-bk-submit");
        btn.disabled = true; btn.textContent = "กำลังบันทึกการจอง...";
        const r = await api("/book", {
          method: "POST",
          body: JSON.stringify({
            ticketId: myTicketId,
            playerName: displayName,
            date: dateStr,
            hours,
            couponCode: appliedCouponInfo ? appliedCouponInfo.code : undefined,
            slipDataUrl: state.pendingSlipDataUrl,
          }),
        });
        if (!r.ok) {
          showToast(r.data?.message || "จองไม่สำเร็จ", 4500);
          btn.disabled = false;
          btn.textContent = useOhnPayFlow ? `💳 ไปหน้าชำระเงิน & แนบสลิป (฿${amount})` : "✅ ยืนยันการจองคิว";
          return;
        }
        state.selectedHours = [];
        closeModal();
        applyState(r.data.state);

        if (r.data.ohnpay && r.data.paymentUrl) {
          showToast("กำลังพาไปหน้าชำระเงิน OhnPay...", 2500);
          window.location.href = r.data.paymentUrl;
          return;
        }

        if (r.data.status === "CONFIRMED") {
          playChime();
          const b = getBangkokParts();
          if (dateStr === b.dateStr && hours.includes(b.hour)) {
            showToast("จองสำเร็จ! กำลังเข้าห้องเกมให้ทันที...", 2500);
            setTimeout(() => enterStreamNow(), 600);
          } else {
            showToast("จองคิวสำเร็จแล้ว! ระบบจะแจ้งเตือนก่อนถึงคิว 10 นาทีทางอีเมล", 5000);
          }
        } else {
          showToast("ส่งสลิปจองคิวเรียบร้อย! เมื่ออนุมัติระบบจะส่งอีเมลแจ้งทันที", 5200);
        }
      });
    }

    await fetchQrAndRender();
  }

  /* ------------------------------------------------------------------------
     Member Booking History Modal (My Bookings + Loyalty Progress)
     ------------------------------------------------------------------------ */
  async function openMemberHistoryModal() {
    if (!state.member) {
      openMemberAuthModal("login");
      return;
    }
    modalHostEl.innerHTML = `
      <div class="jk-modal-bg open" id="jk-mh-bg">
        <div class="jk-modal wide">
          <div class="jk-modal-head">
            <div class="jk-modal-title">📋 ประวัติการจอง & สิทธิ์สมาชิกของฉัน</div>
            <button id="jk-m-close" class="jk-btn" type="button">✕</button>
          </div>
          <div id="jk-mh-body" style="padding:18px;text-align:center;color:var(--jk-text-3);">กำลังโหลดข้อมูลประวัติการจอง...</div>
        </div>
      </div>`;
    document.getElementById("jk-m-close").addEventListener("click", closeModal);
    document.getElementById("jk-mh-bg").addEventListener("click", (e) => { if (e.target.id === "jk-mh-bg") closeModal(); });

    const r = await api("/member/history");
    const bodyEl = document.getElementById("jk-mh-body");
    if (!bodyEl) return;
    if (!r.ok) {
      bodyEl.innerHTML = `<div style="color:#fda4af;">${esc(r.data?.message || "โหลดประวัติไม่สำเร็จ")}</div>`;
      return;
    }
    const sum = r.data.summary || {};
    const list = Array.isArray(r.data.history) ? r.data.history : [];
    const lPct = Math.min(100, Math.round((Number(sum.loyaltyHours || 0) / 10) * 100));

    const statusBadge = (st) => {
      if (st === "CONFIRMED" || st === "PLAYING") return `<span class="jk-hist-badge ok">${st === "PLAYING" ? "กำลังเล่น" : "อนุมัติแล้ว"}</span>`;
      if (st === "PENDING") return `<span class="jk-hist-badge wait">รอตรวจสลิป</span>`;
      if (st === "REJECTED") return `<span class="jk-hist-badge bad">ไม่ผ่าน</span>`;
      return `<span class="jk-hist-badge mut">ยกเลิก</span>`;
    };

    const rowsHtml = list.length
      ? list.map((it) => `
          <div class="jk-hist-row">
            <div>
              <div style="font-size:14px;font-weight:600;color:#f8fafc;">${formatThaiDate(it.date)} · <span class="jk-tnum" style="color:#6ee7b7;">${(it.hours || []).map(formatHourRange).join(", ")}</span></div>
              <div style="font-size:12px;color:#94a3b8;margin-top:2px;">
                ${esc(it.gameTitle || "GTA VI")} · ${it.hoursCount || (it.hours || []).length} ชม.
                ${it.paymentMethod === "FREE_CREDIT" ? ` · <span style="color:#fde68a;font-weight:600;">🎁 ใช้สิทธิ์ฟรี</span>` : ""}
                ${it.couponCode ? ` · <span style="color:#67e8f9;font-weight:600;">🎟 ${esc(it.couponCode)} (-฿${it.discountAmount || 0})</span>` : ""}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <div class="jk-tnum" style="font-size:15px;font-weight:700;color:#fbbf24;">฿${Number(it.amount || 0)}</div>
              ${statusBadge(it.status)}
            </div>
          </div>
        `).join("")
      : `<div style="padding:28px 12px;text-align:center;color:#94a3b8;font-size:13.5px;">ยังไม่มีประวัติการจองคิวในบัญชีนี้ — เลือกเวลาว่างในตารางเพื่อเริ่มเล่นได้เลยครับ!</div>`;

    bodyEl.style.textAlign = "left";
    bodyEl.style.padding = "0";
    bodyEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-bottom:14px;">
        <div class="jk-mh-stat"><span>จองทั้งหมด</span><strong class="jk-tnum">${sum.totalBookings || 0} ครั้ง</strong></div>
        <div class="jk-mh-stat"><span>ยอดใช้จ่ายสะสม</span><strong class="jk-tnum" style="color:#fbbf24;">฿${Number(sum.totalSpent || 0).toLocaleString()}</strong></div>
        <div class="jk-mh-stat"><span>สะสม 10+1</span><strong class="jk-tnum" style="color:#38bdf8;">${sum.loyaltyHours || 0}/10 ชม.</strong></div>
        <div class="jk-mh-stat"><span>สิทธิ์เล่นฟรีคงเหลือ</span><strong class="jk-tnum" style="color:#34d399;">${sum.freeHours || 0} ชม.</strong></div>
      </div>
      <div style="padding:10px 14px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid var(--jk-border);margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;color:#cbd5e1;margin-bottom:6px;">
          <span>ความคืบหน้า JKHub Play Pass (ครบ 10 ชม. รับฟรี 1 ชม.)</span>
          <strong class="jk-tnum" style="color:#38bdf8;">${sum.loyaltyHours || 0}/10</strong>
        </div>
        <div style="height:8px;border-radius:99px;background:rgba(255,255,255,0.08);overflow:hidden;">
          <div style="width:${lPct}%;height:100%;background:linear-gradient(90deg,#22d3ee,#34d399);border-radius:99px;"></div>
        </div>
      </div>
      <div style="max-height:360px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">${rowsHtml}</div>
    `;
  }

  /* ------------------------------------------------------------------------
     Admin Coupon Manager Modal
     ------------------------------------------------------------------------ */
  async function openAdminCouponsModal() {
    modalHostEl.innerHTML = `
      <div class="jk-modal-bg open" id="jk-cp-bg">
        <div class="jk-modal wide">
          <div class="jk-modal-head">
            <div class="jk-modal-title">🎟 จัดการโค้ดส่วนลด / คูปองโปรโมชั่น</div>
            <button id="jk-m-close" class="jk-btn" type="button">✕</button>
          </div>
          <div id="jk-cp-body" style="padding:18px;text-align:center;color:var(--jk-text-3);">กำลังโหลดรายการโค้ด...</div>
        </div>
      </div>`;
    document.getElementById("jk-m-close").addEventListener("click", closeModal);
    document.getElementById("jk-cp-bg").addEventListener("click", (e) => { if (e.target.id === "jk-cp-bg") closeModal(); });

    async function renderCouponsUI(list) {
      const el = document.getElementById("jk-cp-body");
      if (!el) return;
      el.style.textAlign = "left";
      el.style.padding = "0";
      const rows = list.length
        ? list.map((c) => {
            const discTxt = c.discountType === "PERCENT" ? `ลด ${c.discountValue}%${c.maxDiscount > 0 ? ` (สูงสุด ฿${c.maxDiscount})` : ""}` : `ลด ฿${c.discountValue}`;
            const expTxt = c.expiresAt ? formatThaiDateTime(c.expiresAt) : "ไม่หมดอายุ";
            return `
              <div class="jk-hist-row" style="align-items:flex-start;">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="jk-tnum" style="font-size:15px;font-weight:700;color:#22d3ee;">${esc(c.code)}</span>
                    <span class="jk-hist-badge ${c.active ? "ok" : "mut"}">${c.active ? "เปิดใช้งาน" : "ปิดอยู่"}</span>
                    <span style="font-size:12.5px;font-weight:600;color:#fde68a;">${discTxt}</span>
                  </div>
                  <div style="font-size:12px;color:#94a3b8;margin-top:3px;">
                    ใช้แล้ว <b>${c.usedCount || 0}</b>${c.usageLimit > 0 ? `/${c.usageLimit}` : " (ไม่จำกัด)"}
                    ${c.perMemberLimit > 0 ? ` · ${c.perMemberLimit} ครั้ง/คน` : ""}
                    ${c.minHours > 0 ? ` · ขั้นต่ำ ${c.minHours} ชม.` : ""}
                    ${c.maxHours > 0 ? ` · สูงสุด ${c.maxHours} ชม./บิล` : ""}
                    ${c.maxHoursPerMember > 0 ? ` · โควตา ${c.maxHoursPerMember} ชม./คน` : ""}
                    ${c.minSpend > 0 ? ` · ขั้นต่ำ ฿${c.minSpend}` : ""}
                    ${c.firstTimeOnly ? ` · ลูกค้าใหม่เท่านั้น` : ""}
                    · หมดอายุ: ${expTxt}
                  </div>
                  ${c.note ? `<div style="font-size:12px;color:#cbd5e1;margin-top:2px;">${esc(c.note)}</div>` : ""}
                </div>
                <div style="display:flex;gap:6px;flex-shrink:0;">
                  <button class="jk-btn jk-cp-toggle" data-code="${esc(c.code)}" data-active="${c.active ? "1" : "0"}" style="font-size:12px !important;padding:6px 10px !important;" type="button">${c.active ? "ปิด" : "เปิด"}</button>
                  <button class="jk-btn-danger jk-cp-del" data-code="${esc(c.code)}" style="font-size:12px !important;padding:6px 10px !important;" type="button">ลบ</button>
                </div>
              </div>
            `;
          }).join("")
        : `<div style="padding:18px;text-align:center;color:#94a3b8;font-size:13px;">ยังไม่มีโค้ดส่วนลด — สร้างโค้ดแรกด้านบนได้เลย (เช่น NEW10 ลด 10 บาทลูกค้าใหม่)</div>`;

      el.innerHTML = `
        <div style="padding:14px;border-radius:14px;background:rgba(255,255,255,0.03);border:1px solid var(--jk-border);margin-bottom:14px;">
          <div style="font-size:13.5px;font-weight:700;color:#fff;margin-bottom:10px;">➕ สร้าง / แก้ไขโค้ดส่วนลด</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-bottom:8px;">
            <div class="jk-field" style="margin:0;"><label>รหัสโค้ด</label><input id="jk-cp-code" type="text" placeholder="NEW10" style="text-transform:uppercase;"></div>
            <div class="jk-field" style="margin:0;"><label>ประเภท</label><select id="jk-cp-type"><option value="FIXED">ลดเป็นบาท (฿)</option><option value="PERCENT">ลดเป็นเปอร์เซ็นต์ (%)</option></select></div>
            <div class="jk-field" style="margin:0;"><label>มูลค่าส่วนลด</label><input id="jk-cp-val" type="number" min="1" value="10"></div>
            <div class="jk-field" style="margin:0;"><label>ลดสูงสุด (กรณี %)</label><input id="jk-cp-max" type="number" min="0" value="0"></div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-bottom:8px;">
            <div class="jk-field" style="margin:0;"><label>ขั้นต่ำ (บาท)</label><input id="jk-cp-minspend" type="number" min="0" value="0"></div>
            <div class="jk-field" style="margin:0;"><label>ขั้นต่ำ (ชม.)</label><input id="jk-cp-minhrs" type="number" min="0" value="1"></div>
            <div class="jk-field" style="margin:0;"><label>สูงสุด/บิล (ชม.)</label><input id="jk-cp-maxhrs" type="number" min="0" value="0"></div>
            <div class="jk-field" style="margin:0;"><label>โควตา ชม./คน (0=ไม่จำกัด)</label><input id="jk-cp-maxhrs-mem" type="number" min="0" value="0"></div>
            <div class="jk-field" style="margin:0;"><label>สิทธิ์รวม (0=ไม่จำกัด)</label><input id="jk-cp-limit" type="number" min="0" value="0"></div>
            <div class="jk-field" style="margin:0;"><label>ต่อคน (0=ไม่จำกัด)</label><input id="jk-cp-permem" type="number" min="0" value="1"></div>
          </div>
          <div style="display:grid;grid-template-columns:1.2fr 1fr auto;gap:8px;align-items:end;margin-bottom:8px;">
            <div class="jk-field" style="margin:0;"><label>คำอธิบายสั้น ๆ</label><input id="jk-cp-note" type="text" placeholder="ลด 10 บาทสำหรับลูกค้าใหม่"></div>
            <div class="jk-field" style="margin:0;"><label>วันหมดอายุ (เว้นว่าง=ไม่จำกัด)</label><input id="jk-cp-exp" type="date"></div>
            <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:#fde68a;padding-bottom:8px;cursor:pointer;white-space:nowrap;">
              <input id="jk-cp-first" type="checkbox"> เฉพาะลูกค้าใหม่
            </label>
          </div>
          <button id="jk-cp-save" class="jk-btn-play" style="width:100%;padding:9px 14px !important;font-size:13.5px !important;" type="button">💾 บันทึกโค้ดส่วนลด</button>
        </div>
        <div style="font-size:13px;font-weight:700;color:#cbd5e1;margin-bottom:8px;">รายการโค้ดทั้งหมด (${list.length})</div>
        <div style="max-height:290px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">${rows}</div>
      `;

      document.getElementById("jk-cp-save").addEventListener("click", async () => {
        const code = document.getElementById("jk-cp-code").value.trim().toUpperCase();
        if (!code) return showToast("กรุณากรอกรหัสโค้ด");
        const saveRes = await api("/admin/coupon-save", {
          method: "POST",
          body: JSON.stringify({
            code,
            discountType: document.getElementById("jk-cp-type").value,
            discountValue: Number(document.getElementById("jk-cp-val").value || 0),
            maxDiscount: Number(document.getElementById("jk-cp-max").value || 0),
            minSpend: Number(document.getElementById("jk-cp-minspend").value || 0),
            minHours: Number(document.getElementById("jk-cp-minhrs").value || 0),
            maxHours: Number(document.getElementById("jk-cp-maxhrs").value || 0),
            maxHoursPerMember: Number(document.getElementById("jk-cp-maxhrs-mem").value || 0),
            usageLimit: Number(document.getElementById("jk-cp-limit").value || 0),
            perMemberLimit: Number(document.getElementById("jk-cp-permem").value || 0),
            note: document.getElementById("jk-cp-note").value.trim(),
            expiresAt: document.getElementById("jk-cp-exp").value || null,
            firstTimeOnly: document.getElementById("jk-cp-first").checked,
            active: true,
          }),
        });
        if (!saveRes.ok) return showToast(saveRes.data?.message || "บันทึกโค้ดไม่สำเร็จ");
        showToast(`บันทึกโค้ด ${code} เรียบร้อย!`);
        renderCouponsUI(saveRes.data.coupons || []);
      });

      el.querySelectorAll(".jk-cp-toggle").forEach((b) => {
        b.addEventListener("click", async () => {
          const r2 = await api("/admin/coupon-toggle", {
            method: "POST",
            body: JSON.stringify({ code: b.dataset.code, active: b.dataset.active !== "1" }),
          });
          if (r2.ok) renderCouponsUI(r2.data.coupons || []);
        });
      });
      el.querySelectorAll(".jk-cp-del").forEach((b) => {
        b.addEventListener("click", async () => {
          if (!confirm(`ลบโค้ด ${b.dataset.code}?`)) return;
          const r2 = await api("/admin/coupon-delete", {
            method: "POST",
            body: JSON.stringify({ code: b.dataset.code }),
          });
          if (r2.ok) { showToast(`ลบโค้ด ${b.dataset.code} แล้ว`); renderCouponsUI(r2.data.coupons || []); }
        });
      });
    }

    const res = await api("/admin/coupons");
    if (!res.ok) {
      const el = document.getElementById("jk-cp-body");
      if (el) el.innerHTML = `<div style="color:#fda4af;">โหลดรายการโค้ดไม่สำเร็จ</div>`;
      return;
    }
    renderCouponsUI(res.data.coupons || []);
  }

  /* ------------------------------------------------------------------------
     Admin Login & Multi-Tab Production Settings Modal (PromptPay + Gmail SMTP + Bridge)
     ------------------------------------------------------------------------ */
  function openAdminLoginModal() {
    modalHostEl.innerHTML = `
      <div class="jk-modal-bg open" id="jk-adm-login-bg">
        <div class="jk-modal">
          <div class="jk-modal-head">
            <div class="jk-modal-title">เข้าสู่ระบบแอดมิน (เจ้าของร้าน)</div>
            <button id="jk-m-close" class="jk-btn" type="button">✕</button>
          </div>
          <form id="jk-adm-login-form">
            <div class="jk-field">
              <label>ชื่อผู้ใช้แอดมิน (Moonlight Admin)</label>
              <input id="jk-au" type="text" autocomplete="username" value="admin" required>
            </div>
            <div class="jk-field">
              <label>รหัสผ่าน</label>
              <input id="jk-ap" type="password" autocomplete="current-password" required placeholder="กรอกรหัสผ่านแอดมิน">
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--jk-text-2);margin-bottom:14px;cursor:pointer;">
              <input id="jk-save-bridge" type="checkbox" checked style="width:16px;height:16px;">
              <span>ผูกบัญชีนี้เป็นตัวเชื่อมสตรีมอัตโนมัติให้สมาชิกที่จ่ายเงินแล้ว</span>
            </label>
            <button id="jk-adm-submit" type="submit" class="jk-btn-primary" style="width:100%;">เข้าสู่ระบบแอดมิน</button>
          </form>
        </div>
      </div>
    `;
    document.getElementById("jk-m-close").addEventListener("click", closeModal);
    document.getElementById("jk-adm-login-bg").addEventListener("click", (e) => { if (e.target.id === "jk-adm-login-bg") closeModal(); });

    document.getElementById("jk-adm-login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const u = document.getElementById("jk-au").value.trim();
      const p = document.getElementById("jk-ap").value;
      const saveBridge = document.getElementById("jk-save-bridge").checked;
      const btn = document.getElementById("jk-adm-submit");
      btn.disabled = true; btn.textContent = "กำลังตรวจสอบ...";

      const r = await api("/admin/login", {
        method: "POST",
        body: JSON.stringify({ username: u, password: p, saveBridge }),
      });
      if (!r.ok) {
        showToast(r.data?.message || "ชื่อผู้ใช้หรือรหัสผ่านแอดมินไม่ถูกต้อง", 4000);
        btn.disabled = false; btn.textContent = "เข้าสู่ระบบแอดมิน";
        return;
      }
      closeModal();
      applyState(r.data.state, false);
      connectSSE();
      await syncCatalogFromMoonlight(true);
      await fetchFullState();
      showToast("เข้าสู่ระบบแอดมินสำเร็จ!");
    });
  }

  /* ------------------------------------------------------------------------
     Admin Manual Assign / Confirm Slot for Customer Modal
     ------------------------------------------------------------------------ */
  async function openAdminAssignModal() {
    if (!state.isAdmin || !state.data) return;
    modalHostEl.innerHTML = `
      <div class="jk-modal-bg open" id="jk-assign-bg">
        <div class="jk-modal">
          <div class="jk-modal-head">
            <div class="jk-modal-title">➕ ลงคิว / ยืนยันให้ลูกค้า (Admin)</div>
            <button id="jk-m-close" class="jk-btn" type="button">✕</button>
          </div>
          <div style="text-align:center;padding:24px;color:var(--jk-text-3);font-size:13px;">กำลังโหลดรายชื่อสมาชิก...</div>
        </div>
      </div>
    `;
    document.getElementById("jk-m-close").addEventListener("click", closeModal);
    document.getElementById("jk-assign-bg").addEventListener("click", (e) => { if (e.target.id === "jk-assign-bg") closeModal(); });

    const res = await api("/admin/members");
    const members = (res.ok && Array.isArray(res.data?.members)) ? res.data.members : [];
    const d = state.data;
    const b = getBangkokParts();
    let targetDate = d.today;
    let pickedHours = [b.hour];
    let selectedMemberId = members[0]?.id || "";

    function drawAssign() {
      const memberOptions = members.map((m) =>
        `<option value="${esc(m.id)}" ${m.id === selectedMemberId ? "selected" : ""}>${esc(m.displayName)} (${esc(m.email)})</option>`
      ).join("");

      const hourBtns = [];
      for (let h = 0; h < 24; h++) {
        const isPast = targetDate === d.today && h < b.hour;
        if (isPast) continue;
        const existing = getSlot(targetDate, h);
        const sel = pickedHours.includes(h);
        hourBtns.push(
          `<button type="button" class="jk-assign-hr-btn jk-tnum ${existing ? "is-taken" : ""} ${sel ? "is-selected" : ""}" data-ah="${h}">${pad2(h)}:00${existing ? " •" : ""}</button>`
        );
      }

      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-assign-bg">
          <div class="jk-modal">
            <div class="jk-modal-head">
              <div class="jk-modal-title">➕ ลงคิว / ยืนยันให้ลูกค้า (Admin)</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>
            <p style="font-size:12.5px;color:var(--jk-text-2);margin:0 0 12px;line-height:1.5;">
              ใช้กรณีลูกค้าโอนเงินมาแล้วแต่ลืมกดปุ่มยืนยัน หรือต้องการลงคิวอนุมัติให้ลูกค้าเข้าเล่นได้ทันที (ผูกเข้าบัญชีสมาชิกโดยตรง)
            </p>
            <div class="jk-field">
              <label>เลือกลูกค้า (เรียงจากคนสมัครล่าสุดไว้ด้านบน)</label>
              <select id="jk-as-member">
                ${memberOptions}
                <option value="" ${!selectedMemberId ? "selected" : ""}>-- กรอกชื่อลูกค้าเอง (ไม่ผูกบัญชี) --</option>
              </select>
            </div>
            <div class="jk-field" id="jk-as-custom-wrap" style="${selectedMemberId ? "display:none;" : ""}">
              <label>ชื่อลูกค้า</label>
              <input id="jk-as-custom-name" type="text" placeholder="เช่น บอล, อาร์ต">
            </div>
            <div class="jk-field">
              <label>วันที่ (จองล่วงหน้าได้ 7 วัน)</label>
              <div class="jk-tabs" style="margin-bottom:0;flex-wrap:wrap;gap:6px;">
                ${getAvailableDates().map((dt) => `<button type="button" class="jk-tab-btn ${targetDate === dt ? "active" : ""}" data-adate="${dt}" style="flex:0 0 auto;padding:6px 10px;">${formatDateLabel(dt)}</button>`).join("")}
              </div>
            </div>
            <div class="jk-field">
              <label>เลือกชั่วโมงที่ต้องการอนุมัติให้เล่น (เลือกได้หลายชั่วโมง)</label>
              <div class="jk-assign-hours-grid">${hourBtns.join("")}</div>
            </div>
            <div class="jk-modal-sticky-foot">
              <button id="jk-as-submit" class="jk-btn-play" style="width:100%;" type="button">
                ✓ ยืนยันลงคิวให้ลูกค้าทันที (${pickedHours.length} ชม.)
              </button>
            </div>
          </div>
        </div>
      `;

      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-assign-bg").addEventListener("click", (e) => { if (e.target.id === "jk-assign-bg") closeModal(); });

      const selEl = document.getElementById("jk-as-member");
      selEl.addEventListener("change", () => {
        selectedMemberId = selEl.value;
        const cw = document.getElementById("jk-as-custom-wrap");
        if (cw) cw.style.display = selectedMemberId ? "none" : "";
      });

      modalHostEl.querySelectorAll("[data-adate]").forEach((btn) => {
        btn.addEventListener("click", () => {
          targetDate = btn.getAttribute("data-adate");
          pickedHours = targetDate === d.today ? [b.hour] : [0];
          drawAssign();
        });
      });

      modalHostEl.querySelectorAll("[data-ah]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const h = Number(btn.getAttribute("data-ah"));
          const idx = pickedHours.indexOf(h);
          if (idx >= 0) pickedHours.splice(idx, 1);
          else pickedHours.push(h);
          pickedHours.sort((a, b2) => a - b2);
          drawAssign();
        });
      });

      document.getElementById("jk-as-submit").addEventListener("click", async () => {
        if (!pickedHours.length) return showToast("กรุณาเลือกอย่างน้อย 1 ชั่วโมง", 3000);
        const customName = (document.getElementById("jk-as-custom-name")?.value || "").trim();
        const btn = document.getElementById("jk-as-submit");
        btn.disabled = true;
        btn.textContent = "กำลังลงคิวและอนุมัติ...";
        const r = await api("/admin/assign-slot", {
          method: "POST",
          body: JSON.stringify({
            memberId: selectedMemberId || null,
            playerName: customName || "ลูกค้า",
            date: targetDate,
            hours: pickedHours,
          }),
        });
        if (!r.ok) {
          showToast(r.data?.message || "ลงคิวไม่สำเร็จ", 4000);
          btn.disabled = false;
          btn.textContent = `✓ ยืนยันลงคิวให้ลูกค้าทันที (${pickedHours.length} ชม.)`;
          return;
        }
        closeModal();
        applyState(r.data.state, false);
        showToast("อนุมัติและลงคิวให้ลูกค้าเรียบร้อย! ลูกค้ากดเข้าเล่นได้ทันที", 4500);
      });
    }

    drawAssign();
  }

  /* ------------------------------------------------------------------------
     Admin-Only Member Directory Modal (Registration History)
     ------------------------------------------------------------------------ */
  async function openMembersHistoryModal() {
    if (!state.isAdmin) return;
    modalHostEl.innerHTML = `
      <div class="jk-modal-bg open" id="jk-memdir-bg">
        <div class="jk-modal jk-modal-wide">
          <div class="jk-modal-head">
            <div class="jk-modal-title">👥 ประวัติสมาชิกที่ลงทะเบียน (Admin Only)</div>
            <button id="jk-m-close" class="jk-btn" type="button">✕</button>
          </div>
          <div style="text-align:center;padding:24px;color:var(--jk-text-3);font-size:13.5px;">กำลังโหลดรายชื่อสมาชิก...</div>
        </div>
      </div>
    `;
    document.getElementById("jk-m-close").addEventListener("click", closeModal);
    document.getElementById("jk-memdir-bg").addEventListener("click", (e) => { if (e.target.id === "jk-memdir-bg") closeModal(); });

    const res = await api("/admin/members");
    if (!res.ok) {
      showToast(res.data?.message || "โหลดรายชื่อสมาชิกไม่สำเร็จ");
      closeModal();
      return;
    }

    const allMembers = res.data.members || [];
    let query = "";

    function drawList() {
      const q = query.trim().toLowerCase();
      const filtered = q
        ? allMembers.filter((m) =>
            (m.displayName || "").toLowerCase().includes(q) ||
            (m.email || "").toLowerCase().includes(q) ||
            (m.phone || "").toLowerCase().includes(q)
          )
        : allMembers;

      const listEl = document.getElementById("jk-memdir-list");
      const countEl = document.getElementById("jk-memdir-count");
      if (countEl) countEl.textContent = `แสดง ${filtered.length} จากทั้งหมด ${allMembers.length} บัญชี`;
      if (!listEl) return;

      if (filtered.length === 0) {
        listEl.innerHTML = `<div style="text-align:center;padding:28px;color:var(--jk-text-3);font-size:13px;">${allMembers.length === 0 ? "ยังไม่มีลูกค้าสมัครสมาชิก" : "ไม่พบสมาชิกที่ตรงกับคำค้นหา"}</div>`;
        return;
      }

      listEl.innerHTML = filtered.map((m, idx) => `
        <div class="jk-member-item">
          <div style="min-width:0;flex:1;">
            <div class="jk-member-name">
              <span class="jk-tnum" style="color:var(--jk-text-3);font-size:12px;">#${allMembers.length - allMembers.indexOf(m)}</span>
              <span>${esc(m.displayName)}</span>
            </div>
            <div class="jk-member-email">✉ ${esc(m.email)}</div>
            <div class="jk-member-meta jk-tnum">
              ${m.phone ? `📞 ${esc(m.phone)} • ` : ""}สมัครเมื่อ: ${formatThaiDateTime(m.createdAt)}<br>
              เข้าใช้งานล่าสุด: ${formatThaiDateTime(m.lastLoginAt)}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
            <span class="jk-member-stat-badge jk-tnum">จองแล้ว ${m.totalBookings || 0} ครั้ง</span>
          </div>
        </div>
      `).join("");
    }

    modalHostEl.innerHTML = `
      <div class="jk-modal-bg open" id="jk-memdir-bg">
        <div class="jk-modal jk-modal-wide">
          <div class="jk-modal-head">
            <div class="jk-modal-title">👥 ประวัติสมาชิกที่ลงทะเบียน (Admin Only)</div>
            <button id="jk-m-close" class="jk-btn" type="button">✕</button>
          </div>
          <div class="jk-member-search-row">
            <input id="jk-memdir-q" type="text" placeholder="ค้นหาด้วยชื่อเล่น, อีเมล หรือเบอร์โทร...">
            <button id="jk-memdir-refresh" class="jk-btn" type="button">↻ รีเฟรช</button>
          </div>
          <div class="jk-member-summary">
            <span id="jk-memdir-count" class="jk-tnum"></span>
            <span>ข้อมูลนี้มองเห็นได้เฉพาะแอดมินเท่านั้น</span>
          </div>
          <div id="jk-memdir-list" class="jk-member-list"></div>
        </div>
      </div>
    `;

    document.getElementById("jk-m-close").addEventListener("click", closeModal);
    document.getElementById("jk-memdir-bg").addEventListener("click", (e) => { if (e.target.id === "jk-memdir-bg") closeModal(); });
    document.getElementById("jk-memdir-q").addEventListener("input", (e) => { query = e.target.value; drawList(); });
    document.getElementById("jk-memdir-refresh").addEventListener("click", openMembersHistoryModal);
    drawList();
  }

  function openShopSettingsModal(initialTab) {
    let tab = initialTab || "shop";

    function draw() {
      const s = state.data?.settings || {};
      const mc = state.data?.mailConfig || {};
      const nc = state.data?.notifyConfig || {};
      const op = state.data?.ohnpayConfig || {};
      const opMethods = Array.isArray(op.paymentMethods) ? op.paymentMethods : ["SLIP"];
      const webhookUrl = `${window.location.origin}/api/jkhub/ohnpay/webhook`;
      modalHostEl.innerHTML = `
        <div class="jk-modal-bg open" id="jk-set-bg">
          <div class="jk-modal ${tab === "notify" || tab === "ohnpay" ? "jk-modal-wide" : ""}">
            <div class="jk-modal-head">
              <div class="jk-modal-title">ตั้งค่าระบบ JKHub (Admin)</div>
              <button id="jk-m-close" class="jk-btn" type="button">✕</button>
            </div>

            <div class="jk-tabs">
              <button class="jk-tab-btn ${tab === "shop" ? "active" : ""}" data-stab="shop" type="button">ร้าน & พร้อมเพย์</button>
              <button class="jk-tab-btn ${tab === "ohnpay" ? "active" : ""}" data-stab="ohnpay" type="button">💳 OhnPay อัตโนมัติ</button>
              <button class="jk-tab-btn ${tab === "notify" ? "active" : ""}" data-stab="notify" type="button">🔔 แจ้งเตือนสลิป</button>
              <button class="jk-tab-btn ${tab === "mail" ? "active" : ""}" data-stab="mail" type="button">Email OTP (ฟรี)</button>
              <button class="jk-tab-btn ${tab === "bridge" ? "active" : ""}" data-stab="bridge" type="button">Stream Bridge</button>
            </div>

            ${tab === "shop" ? `
              ${op.ready ? `<div style="margin-bottom:12px;padding:10px 12px;border-radius:10px;background:rgba(16,185,129,0.14);border:1px solid rgba(52,211,153,0.45);font-size:12.5px;color:#6ee7b7;">✓ เปิดระบบตรวจสลิปอัตโนมัติ <strong>OhnPay (${op.mode === "test" ? "Sandbox" : "Live"})</strong> อยู่ — ลูกค้าที่จองจะถูกพาไปชำระเงินและอนุมัติอัตโนมัติทันที</div>` : ""}
              <div class="jk-field"><label>ชื่อร้าน</label><input id="jk-s-name" type="text" value="${esc(s.shopName || "JKHub Cloud Gaming")}"></div>
              <div class="jk-field"><label>ราคาต่อชั่วโมง (บาท/ชม.) — ใส่ 0 เพื่อทดลองฟรี</label><input id="jk-s-price" type="number" min="0" max="9999" value="${Number(s.pricePerHour ?? 30)}"></div>
              <div class="jk-field"><label>เบอร์พร้อมเพย์ (10 หลัก) หรือ เลขบัตร ปชช. (13 หลัก)</label><input id="jk-s-ppid" type="text" value="${esc(s.promptPayId || "")}" placeholder="0812345678"></div>
              <div class="jk-field"><label>ชื่อบัญชีรับเงิน</label><input id="jk-s-ppname" type="text" value="${esc(s.promptPayName || "JKHub")}"></div>
              <div class="jk-field">
                <label>โหมดอนุมัติการจ่ายเงิน (กรณีไม่ได้เปิด OhnPay)</label>
                <select id="jk-s-auto">
                  <option value="false" ${!s.autoApprove ? "selected" : ""}>แอดมินตรวจสลิปแล้วกดอนุมัติ (แนะนำ)</option>
                  <option value="true" ${s.autoApprove ? "selected" : ""}>อนุมัติอัตโนมัติทันที (เข้าเล่นเลย)</option>
                </select>
              </div>
              <div class="jk-field"><label>ข้อความประกาศหน้าร้าน</label><input id="jk-s-notice" type="text" value="${esc(s.notice || "")}"></div>
              <button id="jk-s-save" class="jk-btn-primary" style="width:100%;" type="button">บันทึกการตั้งค่าร้าน</button>
            ` : tab === "ohnpay" ? `
              <div class="jk-notify-card" style="margin-bottom:12px;">
                <div class="jk-notify-card-head">
                  <div class="jk-notify-card-title">💳 เชื่อมต่อระบบตรวจสลิปอัตโนมัติ OhnPay (โอนเพย์)</div>
                  <span class="jk-notify-pill ${op.ready ? "on" : "off"}">${op.ready ? (op.mode === "test" ? "เปิดอยู่ (SANDBOX)" : "เปิดอยู่ (LIVE)") : "ยังไม่เปิด"}</span>
                </div>
                <p class="jk-notify-guide" style="margin:0;">
                  ดึงค่าทั้งหมดจากหน้า <strong><a href="https://merchant.ohnpay.com" target="_blank" rel="noopener" style="color:#7dd3fc;">merchant.ohnpay.com</a></strong> (ใช้ 3 ค่า: API Key, Secret Key และ Webhook Secret)<br>
                  เมื่อเปิดใช้งาน ลูกค้าที่กดจองจะถูกพาไปหน้าโอนเงินและแนบสลิปของ OhnPay → สลิปถูกตรงจะ<strong>อนุมัติเข้าเล่นอัตโนมัติทันที</strong> · ยอดไม่ตรงส่งเข้ากล่องรอแอดมินตรวจ · สลิปปลอม/ซ้ำเกิน 3 ครั้งหรือหมดเวลาคืนคิวว่างอัตโนมัติ
                </p>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="jk-field">
                  <label>สถานะ OhnPay</label>
                  <select id="jk-op-en">
                    <option value="false" ${!op.enabled ? "selected" : ""}>ปิด (ใช้ QR &amp; ตรวจสลิปมือแบบเดิม)</option>
                    <option value="true" ${op.enabled ? "selected" : ""}>เปิดใช้งานตรวจสลิปอัตโนมัติ</option>
                  </select>
                </div>
                <div class="jk-field">
                  <label>โหมด (Mode)</label>
                  <select id="jk-op-mode">
                    <option value="live" ${op.mode !== "test" ? "selected" : ""}>Live (เงินจริง — Key ขึ้นต้น live_)</option>
                    <option value="test" ${op.mode === "test" ? "selected" : ""}>Sandbox (ทดสอบ — Key ขึ้นต้น test_)</option>
                  </select>
                </div>
              </div>

              <div class="jk-field">
                <label>API Key (live_... หรือ test_...)</label>
                <input id="jk-op-apikey" type="text" value="${esc(op.apiKey || "")}" placeholder="live_xxxxxxxxxxxxxxxx" autocomplete="off">
              </div>

              <div class="jk-field">
                <label>Secret Key (ใช้เซ็นคำขอ API) ${op.hasSecretKey ? `<span style="color:#6ee7b7;font-weight:700;">• บันทึกไว้แล้ว</span>` : ""}</label>
                <input id="jk-op-secret" type="password" placeholder="${op.hasSecretKey ? "บันทึกไว้แล้ว (เว้นว่างหากไม่เปลี่ยน)" : "วาง Secret Key จากหน้า OhnPay"}" autocomplete="new-password">
              </div>

              <div class="jk-field">
                <label>Webhook Secret (ใช้ตรวจลายเซ็น Webhook — คนละตัวกับ Secret Key!) ${op.hasWebhookSecret ? `<span style="color:#6ee7b7;font-weight:700;">• บันทึกไว้แล้ว</span>` : ""}</label>
                <input id="jk-op-whsecret" type="password" placeholder="${op.hasWebhookSecret ? "บันทึกไว้แล้ว (เว้นว่างหากไม่เปลี่ยน)" : "วาง Webhook Secret จากหน้า Webhook ใน OhnPay"}" autocomplete="new-password">
              </div>

              <div class="jk-field">
                <label>ช่องทางชำระเงินที่เปิดให้ลูกค้าเลือกใน OhnPay</label>
                <div style="display:flex;flex-wrap:wrap;gap:12px;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.75);border:1px solid rgba(148,163,184,0.25);font-size:13px;">
                  <label style="display:inline-flex;align-items:center;gap:6px;margin:0;cursor:pointer;">
                    <input type="checkbox" class="jk-op-method" value="SLIP" ${opMethods.includes("SLIP") ? "checked" : ""}> โอนเงินแนบสลิป (SLIP)
                  </label>
                  <label style="display:inline-flex;align-items:center;gap:6px;margin:0;cursor:pointer;">
                    <input type="checkbox" class="jk-op-method" value="PROMPTPAY_QR" ${opMethods.includes("PROMPTPAY_QR") ? "checked" : ""}> พร้อมเพย์ QR อัตโนมัติ
                  </label>
                  <label style="display:inline-flex;align-items:center;gap:6px;margin:0;cursor:pointer;">
                    <input type="checkbox" class="jk-op-method" value="TRUEMONEY_WALLET" ${opMethods.includes("TRUEMONEY_WALLET") ? "checked" : ""}> TrueMoney Wallet
                  </label>
                </div>
                <div style="font-size:11.5px;color:#94a3b8;margin-top:4px;">※ เลือกเฉพาะช่องทางที่คุณเปิดใช้งานไว้ใน Dashboard ของ OhnPay เท่านั้น</div>
              </div>

              <div class="jk-field">
                <label>Webhook URL (นำไปวางในหน้า Webhook ของ OhnPay Dashboard)</label>
                <div style="display:flex;gap:8px;align-items:center;">
                  <input id="jk-op-whurl" type="text" readonly value="${esc(webhookUrl)}" style="flex:1;font-family:monospace;font-size:12.5px;color:#7dd3fc;">
                  <button id="jk-op-copy-wh" class="jk-btn" style="white-space:nowrap;padding:8px 12px !important;font-size:12px !important;" type="button">📋 คัดลอก</button>
                </div>
              </div>

              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button id="jk-op-save" class="jk-btn-primary" style="flex:1.4;min-width:170px;" type="button">💾 บันทึกตั้งค่า OhnPay</button>
                <button id="jk-op-test" class="jk-btn" style="flex:1;min-width:150px;" type="button">🔌 ทดสอบเชื่อมต่อ API</button>
              </div>
              <div id="jk-op-test-out" style="margin-top:10px;font-size:12.5px;color:#94a3b8;"></div>
            ` : tab === "notify" ? `
              <p class="jk-notify-guide" style="margin-bottom:12px;">
                ตั้งค่าให้ระบบ <strong>ส่งข้อความ + รูปสลิป + เสียงแจ้งเตือนเข้าโทรศัพท์</strong> ทันทีเมื่อลูกค้าโอนเงินและกดแนบสลิป (ไม่ต้องเปิดหน้าเว็บค้างไว้)
              </p>

              <!-- 1. Gmail Admin Alert (Ready Immediately!) -->
              <div class="jk-notify-card">
                <div class="jk-notify-card-head">
                  <div class="jk-notify-card-title">📧 1. แจ้งเตือนเข้าอีเมล Gmail (แนบรูปสลิปในเมล)</div>
                  <span class="jk-notify-pill ${nc.emailEnabled && state.data?.mailReady ? "on" : "off"}">${nc.emailEnabled && state.data?.mailReady ? "พร้อมใช้ทันที" : "ยังไม่เปิด"}</span>
                </div>
                <p class="jk-notify-guide">เปิดแจ้งเตือนเข้าแอป Gmail บนมือถือทันที (ใช้ Gmail OTP ของร้านที่เชื่อมไว้แล้ว ส่งรูปรูปสลิป + ปุ่มกดอนุมัติเข้าเมล)</p>
                <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin-bottom:8px;">
                  <div class="jk-field" style="margin:0;">
                    <label>สถานะ</label>
                    <select id="jk-n-email-en">
                      <option value="true" ${nc.emailEnabled !== false ? "selected" : ""}>เปิดใช้งาน (แนะนำ)</option>
                      <option value="false" ${nc.emailEnabled === false ? "selected" : ""}>ปิด</option>
                    </select>
                  </div>
                  <div class="jk-field" style="margin:0;">
                    <label>อีเมลรับแจ้งเตือน (เว้นว่าง = ${esc(mc.smtpUser || "เมลร้าน")})</label>
                    <input id="jk-n-email-to" type="email" value="${esc(nc.adminEmail || "")}" placeholder="${esc(mc.smtpUser || "owner@gmail.com")}">
                  </div>
                </div>
                <button id="jk-n-test-email" class="jk-btn" style="font-size:12px !important;padding:6px 12px !important;" type="button">📨 ทดสอบส่งเข้าอีเมล</button>
              </div>

              <!-- 2. ntfy Mobile App Push + Loud Sound (Easiest Phone Notification!) -->
              <div class="jk-notify-card">
                <div class="jk-notify-card-head">
                  <div class="jk-notify-card-title">📱 2. แจ้งเตือนเข้ามือถือผ่านแอป ntfy (ฟรี มีเสียงดังชัด + รูปสลิป)</div>
                  <span class="jk-notify-pill ${nc.ntfyEnabled && nc.ntfyTopic ? "on" : "off"}">${nc.ntfyEnabled && nc.ntfyTopic ? "เปิดอยู่" : "ยังไม่เปิด"}</span>
                </div>
                <p class="jk-notify-guide">
                  วิธีใช้ (1 นาที): โหลดแอปฟรีชื่อ <strong>ntfy</strong> บน iPhone/Android → กดสุ่มชื่อ Topic ด้านล่าง → เปิดแอป ntfy กด <strong>+</strong> ใส่ชื่อ Topic เดียวกัน<br>
                  <span style="color:#fde68a;">💡 <strong>เคล็ดลับเสียงดังยาว 5–10 วิ แม้ปิดเว็บ/ล็อกจอ:</strong> เข้าตั้งค่าเสียงแจ้งเตือนของแอป ntfy (ช่อง <strong>Urgent / สำคัญมาก</strong>) แล้วเปลี่ยนเป็นเสียงปลุกหรือเสียงเรียกเข้าที่ยาว + เปิดข้ามโหมดห้ามรบกวน (DND)</span>
                </p>
                <div style="display:grid;grid-template-columns:1fr 1.6fr;gap:8px;margin-bottom:8px;">
                  <div class="jk-field" style="margin:0;">
                    <label>สถานะ ntfy</label>
                    <select id="jk-n-ntfy-en">
                      <option value="true" ${nc.ntfyEnabled ? "selected" : ""}>เปิดแจ้งเตือน</option>
                      <option value="false" ${!nc.ntfyEnabled ? "selected" : ""}>ปิด</option>
                    </select>
                  </div>
                  <div class="jk-field" style="margin:0;">
                    <label>ชื่อ Topic ลับเฉพาะร้านคุณ</label>
                    <div style="display:flex;gap:6px;">
                      <input id="jk-n-ntfy-topic" type="text" value="${esc(nc.ntfyTopic || "")}" placeholder="เช่น jkhub-slip-9988">
                      <button id="jk-n-ntfy-gen" class="jk-btn" style="white-space:nowrap;padding:6px 10px !important;font-size:12px !important;" type="button">🎲 สุ่ม</button>
                    </div>
                  </div>
                </div>
                <button id="jk-n-test-ntfy" class="jk-btn" style="font-size:12px !important;padding:6px 12px !important;" type="button">🔔 ทดสอบส่งเข้ามือถือ (ntfy)</button>
              </div>

              <!-- 3. Telegram Bot -->
              <div class="jk-notify-card">
                <div class="jk-notify-card-head">
                  <div class="jk-notify-card-title">✈ 3. Telegram Bot (ส่งรูปสลิปเข้าแชท Telegram)</div>
                  <span class="jk-notify-pill ${nc.telegramEnabled && nc.hasTelegramToken && nc.telegramChatId ? "on" : "off"}">${nc.telegramEnabled && nc.hasTelegramToken ? "เปิดอยู่" : "ยังไม่เปิด"}</span>
                </div>
                <p class="jk-notify-guide">สร้างบอทฟรีที่ <code>@BotFather</code> แล้วนำ Token + Chat ID (หาได้จาก <code>@userinfobot</code>) มาวาง</p>
                <div style="display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:8px;margin-bottom:8px;">
                  <div class="jk-field" style="margin:0;">
                    <label>สถานะ</label>
                    <select id="jk-n-tg-en">
                      <option value="true" ${nc.telegramEnabled ? "selected" : ""}>เปิดใช้งาน</option>
                      <option value="false" ${!nc.telegramEnabled ? "selected" : ""}>ปิด</option>
                    </select>
                  </div>
                  <div class="jk-field" style="margin:0;">
                    <label>Bot Token ${nc.hasTelegramToken ? "(บันทึกแล้ว)" : ""}</label>
                    <input id="jk-n-tg-token" type="password" placeholder="123456:ABC-DEF...">
                  </div>
                  <div class="jk-field" style="margin:0;">
                    <label>Chat ID</label>
                    <input id="jk-n-tg-chat" type="text" value="${esc(nc.telegramChatId || "")}" placeholder="เช่น 987654321">
                  </div>
                </div>
                <button id="jk-n-test-tg" class="jk-btn" style="font-size:12px !important;padding:6px 12px !important;" type="button">✈ ทดสอบส่ง Telegram</button>
              </div>

              <!-- 4. Discord Webhook -->
              <div class="jk-notify-card">
                <div class="jk-notify-card-head">
                  <div class="jk-notify-card-title">💬 4. Discord Webhook (ส่งสลิปเข้าห้องแอดมิน Discord)</div>
                  <span class="jk-notify-pill ${nc.discordEnabled && nc.hasDiscordWebhook ? "on" : "off"}">${nc.discordEnabled && nc.hasDiscordWebhook ? "เปิดอยู่" : "ยังไม่เปิด"}</span>
                </div>
                <div style="display:grid;grid-template-columns:1fr 2fr;gap:8px;margin-bottom:8px;">
                  <div class="jk-field" style="margin:0;">
                    <label>สถานะ</label>
                    <select id="jk-n-dc-en">
                      <option value="true" ${nc.discordEnabled ? "selected" : ""}>เปิดใช้งาน</option>
                      <option value="false" ${!nc.discordEnabled ? "selected" : ""}>ปิด</option>
                    </select>
                  </div>
                  <div class="jk-field" style="margin:0;">
                    <label>Webhook URL ${nc.hasDiscordWebhook ? "(บันทึกแล้ว)" : ""}</label>
                    <input id="jk-n-dc-url" type="password" placeholder="https://discord.com/api/webhooks/...">
                  </div>
                </div>
                <button id="jk-n-test-dc" class="jk-btn" style="font-size:12px !important;padding:6px 12px !important;" type="button">💬 ทดสอบส่ง Discord</button>
              </div>

              <div style="display:flex;gap:8px;margin-top:6px;">
                <button id="jk-n-save" class="jk-btn-primary" style="flex:1;" type="button">💾 บันทึกการตั้งค่าแจ้งเตือนสลิป</button>
                <button id="jk-n-test-all" class="jk-btn-play" style="padding:9px 14px !important;font-size:13px !important;" type="button">🔔 ทดสอบทุกช่องทาง</button>
              </div>
            ` : tab === "mail" ? `
              ${state.data?.mailReady
                ? `<div class="jk-smtp-status ok"><strong>✓ เปิดใช้งานส่ง Email OTP จริงแล้ว!</strong> ส่งจาก <code>${esc(mc.smtpUser)}</code> (ไม่แสดงรหัส OTP บนหน้าจอ)</div>`
                : `<div class="jk-smtp-status warn"><strong>⚠ ยังไม่ได้กรอก Gmail ผู้ส่ง และ App Password 16 หลัก</strong> — กรุณากรอกทั้ง 2 ช่องด้านล่างแล้วกด "บันทึกตั้งค่าอีเมล" เพื่อเปิดส่ง OTP เข้าอีเมลลูกค้าจริงทันที</div>`}
              <div class="jk-smtp-guide">
                <strong>วิธีรับ Gmail App Password 16 หลัก (ฟรี 100%):</strong><br>
                1. เปิดการยืนยันแบบ 2 ขั้นตอน (2-Step Verification) ในบัญชี Gmail ของร้าน<br>
                2. เข้าหน้า <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">Google App Passwords ↗</a> ตั้งชื่อแอปว่า <em>JKHub</em><br>
                3. นำรหัส 16 ตัวที่ได้มาวางในช่องด้านล่าง แล้วกด <strong>บันทึกตั้งค่าอีเมล</strong> + <strong>ส่งเมลทดสอบ</strong>
              </div>
              <div class="jk-field">
                <label>สถานะการส่งอีเมลจริง (SMTP)</label>
                <select id="jk-m-en">
                  <option value="true" ${mc.enabled !== false ? "selected" : ""}>เปิดใช้งานส่งอีเมล OTP & แจ้งเตือนจริง (แนะนำ)</option>
                  <option value="false" ${mc.enabled === false ? "selected" : ""}>ปิดชั่วคราว (ใช้โหมดทดสอบแสดง OTP บนหน้าจอ)</option>
                </select>
              </div>
              <div style="display:grid;grid-template-columns:2fr 1fr;gap:8px;">
                <div class="jk-field"><label>SMTP Host</label><input id="jk-m-host" type="text" value="${esc(mc.smtpHost || "smtp.gmail.com")}"></div>
                <div class="jk-field"><label>Port (465 หรือ 587)</label><input id="jk-m-port" type="number" value="${Number(mc.smtpPort || 465)}"></div>
              </div>
              <div class="jk-field"><label>อีเมลผู้ส่ง (Gmail ของร้าน)</label><input id="jk-m-user" type="email" value="${esc(mc.smtpUser || "")}" placeholder="yourshop@gmail.com"></div>
              <div class="jk-field"><label>Gmail App Password 16 หลัก ${mc.hasPassword ? "(บันทึกไว้แล้ว — เว้นว่างหากไม่เปลี่ยน)" : "*"}</label><input id="jk-m-pass" type="password" placeholder="xxxx xxxx xxxx xxxx"></div>
              <div class="jk-field">
                <label>โหมดแสดงรหัส OTP บนหน้าจอ (สำหรับทดสอบ)</label>
                <select id="jk-m-mock">
                  <option value="false" ${!mc.mockOtp ? "selected" : ""}>ปิด (โหมดใช้งานจริง — ลูกค้าดู OTP จากอีเมลเท่านั้น)</option>
                  <option value="true" ${mc.mockOtp ? "selected" : ""}>เปิด (แสดงรหัส OTP บนหน้าจอช่วยทดสอบ)</option>
                </select>
              </div>
              <div style="display:flex;gap:8px;">
                <button id="jk-m-save" class="jk-btn-primary" style="flex:1;" type="button">บันทึกตั้งค่าอีเมล</button>
                <button id="jk-m-test" class="jk-btn" type="button">ส่งเมลทดสอบ</button>
              </div>
            ` : `
              <p style="font-size:13px;color:var(--jk-text-2);margin:0 0 12px;line-height:1.5;">
                บัญชี Moonlight ที่ระบบใช้ล็อกอินเข้าสตรีมให้สมาชิกโดยอัตโนมัติ (สมาชิกไม่ต้องกรอกรหัส Moonlight ซ้ำ) • สถานะ:
                ${state.data?.bridgeReady ? `<strong style="color:#34d399;">พร้อมใช้งาน (${esc(state.data.bridgeUsername)})</strong>` : `<strong style="color:#fbbf24;">ยังไม่ได้ตั้งค่า</strong>`}
              </p>
              <div class="jk-field"><label>Moonlight Username</label><input id="jk-b-user" type="text" value="${esc(state.data?.bridgeUsername || "admin")}"></div>
              <div class="jk-field"><label>Moonlight Password</label><input id="jk-b-pass" type="password" placeholder="กรอกรหัสผ่าน Moonlight"></div>
              <button id="jk-b-save" class="jk-btn-primary" style="width:100%;" type="button">บันทึกบัญชี Stream Bridge</button>
            `}
          </div>
        </div>
      `;

      document.getElementById("jk-m-close").addEventListener("click", closeModal);
      document.getElementById("jk-set-bg").addEventListener("click", (e) => { if (e.target.id === "jk-set-bg") closeModal(); });
      modalHostEl.querySelectorAll("[data-stab]").forEach((b) => {
        b.addEventListener("click", () => { tab = b.getAttribute("data-stab"); draw(); });
      });

      const btnShopSave = document.getElementById("jk-s-save");
      if (btnShopSave) {
        btnShopSave.addEventListener("click", async () => {
          const r = await api("/admin/settings", {
            method: "POST",
            body: JSON.stringify({
              shopName: document.getElementById("jk-s-name").value,
              pricePerHour: Number(document.getElementById("jk-s-price").value || 0),
              promptPayId: document.getElementById("jk-s-ppid").value,
              promptPayName: document.getElementById("jk-s-ppname").value,
              autoApprove: document.getElementById("jk-s-auto").value === "true",
              notice: document.getElementById("jk-s-notice").value,
            }),
          });
          if (r.ok) { applyState(r.data.state); showToast("บันทึกการตั้งค่าร้านสำเร็จ!"); closeModal(); }
          else showToast(r.data?.message || `บันทึกไม่สำเร็จ (${r.status})`);
        });
      }

      const btnOpCopyWh = document.getElementById("jk-op-copy-wh");
      if (btnOpCopyWh) {
        btnOpCopyWh.addEventListener("click", async () => {
          const val = document.getElementById("jk-op-whurl").value;
          try {
            await navigator.clipboard.writeText(val);
            showToast("คัดลอก Webhook URL แล้ว!");
          } catch {
            document.getElementById("jk-op-whurl").select();
            showToast("กด Ctrl+C เพื่อคัดลอก Webhook URL");
          }
        });
      }

      const opApiKeyInput = document.getElementById("jk-op-apikey");
      const opModeSelect = document.getElementById("jk-op-mode");
      if (opApiKeyInput && opModeSelect) {
        const syncModeFromKey = () => {
          const v = opApiKeyInput.value.trim().toLowerCase();
          if (v.startsWith("live_") && opModeSelect.value !== "live") {
            opModeSelect.value = "live";
            showToast("ตรวจพบคีย์ขึ้นต้น live_ → สลับโหมดเป็น Live อัตโนมัติ", 3000);
          } else if (v.startsWith("test_") && opModeSelect.value !== "test") {
            opModeSelect.value = "test";
            showToast("ตรวจพบคีย์ขึ้นต้น test_ → สลับโหมดเป็น Sandbox อัตโนมัติ", 3000);
          }
        };
        opApiKeyInput.addEventListener("input", syncModeFromKey);
        opApiKeyInput.addEventListener("change", syncModeFromKey);
      }

      const btnOpSave = document.getElementById("jk-op-save");
      if (btnOpSave) {
        btnOpSave.addEventListener("click", async () => {
          const out = document.getElementById("jk-op-test-out");
          const methods = Array.from(modalHostEl.querySelectorAll(".jk-op-method:checked")).map((el) => el.value);
          btnOpSave.disabled = true;
          btnOpSave.textContent = "กำลังตรวจสอบ & บันทึก...";
          if (out) { out.style.color = "#94a3b8"; out.textContent = "กำลังตรวจสอบคีย์และช่องทางกับ OhnPay..."; }
          const r = await api("/admin/ohnpay-settings", {
            method: "POST",
            body: JSON.stringify({
              enabled: document.getElementById("jk-op-en").value === "true",
              mode: document.getElementById("jk-op-mode").value,
              apiKey: document.getElementById("jk-op-apikey").value.trim(),
              secretKey: document.getElementById("jk-op-secret").value.trim(),
              webhookSecret: document.getElementById("jk-op-whsecret").value.trim(),
              paymentMethods: methods.length > 0 ? methods : ["SLIP"],
            }),
          });
          if (r.ok) {
            applyState(r.data.state, false);
            draw();
            const warn = r.data.warning;
            if (warn) {
              showToast(`บันทึกแล้ว ✓ (${warn})`, 6500);
            } else {
              showToast(r.data.ohnpayReady ? `บันทึกแล้ว! ระบบ OhnPay (${String(r.data.mode || "").toUpperCase()}) พร้อมใช้งานทันที ✓` : "บันทึกแล้ว (ปิดใช้งาน OhnPay อยู่)", 4500);
            }
          } else {
            const errMsg = r.data?.message || `บันทึกไม่สำเร็จ (${r.status})`;
            if (out) {
              out.style.color = "#fda4af";
              out.textContent = `✕ ${errMsg}`;
            }
            showToast(errMsg, 6000);
            btnOpSave.disabled = false;
            btnOpSave.textContent = "💾 บันทึกตั้งค่า OhnPay";
          }
        });
      }

      const btnOpTest = document.getElementById("jk-op-test");
      if (btnOpTest) {
        btnOpTest.addEventListener("click", async () => {
          const out = document.getElementById("jk-op-test-out");
          btnOpTest.disabled = true;
          btnOpTest.textContent = "กำลังทดสอบ...";
          if (out) { out.style.color = "#94a3b8"; out.textContent = "กำลังเชื่อมต่อ API ของ OhnPay..."; }
          const r = await api("/admin/test-ohnpay", {
            method: "POST",
            body: JSON.stringify({
              mode: document.getElementById("jk-op-mode").value,
              apiKey: document.getElementById("jk-op-apikey").value.trim(),
              secretKey: document.getElementById("jk-op-secret").value.trim(),
            }),
          });
          if (r.ok) {
            const opts = Array.isArray(r.data.payOptions) && r.data.payOptions.length ? r.data.payOptions.join(", ") : "SLIP";
            if (out) {
              out.style.color = "#6ee7b7";
              out.textContent = `✓ เชื่อมต่อ OhnPay (${String(r.data.mode || "").toUpperCase()}) สำเร็จ! ช่องทางที่พร้อมใช้: ${opts}${r.data.acceptingOrders === false ? " (⚠️ ร้านใน OhnPay ปิดรับออเดอร์อยู่)" : ""}`;
            }
            showToast("เชื่อมต่อ OhnPay API สำเร็จ ✓", 3500);
          } else {
            if (out) {
              out.style.color = "#fda4af";
              out.textContent = `✕ ${r.data?.message || "เชื่อมต่อไม่สำเร็จ"}`;
            }
            showToast(r.data?.message || "เชื่อมต่อ OhnPay ไม่สำเร็จ", 4500);
          }
          btnOpTest.disabled = false;
          btnOpTest.textContent = "🔌 ทดสอบเชื่อมต่อ API";
        });
      }

      const btnMailSave = document.getElementById("jk-m-save");
      if (btnMailSave) {
        btnMailSave.addEventListener("click", async () => {
          const r = await api("/admin/mail-settings", {
            method: "POST",
            body: JSON.stringify({
              enabled: document.getElementById("jk-m-en").value === "true",
              smtpHost: document.getElementById("jk-m-host").value,
              smtpPort: Number(document.getElementById("jk-m-port").value || 465),
              smtpUser: document.getElementById("jk-m-user").value,
              smtpPass: document.getElementById("jk-m-pass").value,
              mockOtp: document.getElementById("jk-m-mock").value === "true",
            }),
          });
          if (r.ok) {
            applyState(r.data.state, false);
            draw();
            showToast(r.data.mailReady ? "บันทึกสำเร็จ! ระบบเปิดส่ง Email OTP จริงแล้ว" : "บันทึกแล้ว (กรุณากรอก Gmail + App Password ให้ครบเพื่อส่งเมลจริง)", 4500);
          } else {
            showToast(r.data?.message || "บันทึกไม่สำเร็จ");
          }
        });
      }

      const btnMailTest = document.getElementById("jk-m-test");
      if (btnMailTest) {
        btnMailTest.addEventListener("click", async () => {
          btnMailTest.disabled = true; btnMailTest.textContent = "กำลังส่ง...";
          const r = await api("/admin/test-email", {
            method: "POST",
            body: JSON.stringify({
              to: document.getElementById("jk-m-user").value,
              smtpHost: document.getElementById("jk-m-host").value,
              smtpPort: Number(document.getElementById("jk-m-port").value || 465),
              smtpUser: document.getElementById("jk-m-user").value,
              smtpPass: document.getElementById("jk-m-pass").value,
            }),
          });
          showToast(r.data?.message || (r.ok ? "ส่งสำเร็จ!" : "ส่งไม่สำเร็จ"), 5000);
          btnMailTest.disabled = false; btnMailTest.textContent = "ส่งเมลทดสอบ";
        });
      }

      const btnBridgeSave = document.getElementById("jk-b-save");
      if (btnBridgeSave) {
        btnBridgeSave.addEventListener("click", async () => {
          const r = await api("/admin/bridge", {
            method: "POST",
            body: JSON.stringify({
              username: document.getElementById("jk-b-user").value.trim(),
              password: document.getElementById("jk-b-pass").value,
            }),
          });
          if (r.ok) { await fetchFullState(); showToast("บันทึก Stream Bridge สำเร็จ!"); }
          else showToast(r.data?.message || "บัญชีไม่ถูกต้อง");
        });
      }

      const btnNtfyGen = document.getElementById("jk-n-ntfy-gen");
      if (btnNtfyGen) {
        btnNtfyGen.addEventListener("click", () => {
          const rand = Math.random().toString(36).slice(2, 8) + Math.floor(100 + Math.random() * 900);
          const inp = document.getElementById("jk-n-ntfy-topic");
          const enSel = document.getElementById("jk-n-ntfy-en");
          if (inp) inp.value = "jkhub-slip-" + rand;
          if (enSel) enSel.value = "true";
          showToast("สุ่มชื่อ Topic แล้ว! ให้นำชื่อนี้ไปกด + ในแอป ntfy บนมือถือ แล้วกดบันทึก", 4500);
        });
      }

      function gatherNotifyPayload() {
        return {
          emailEnabled: document.getElementById("jk-n-email-en").value === "true",
          adminEmail: document.getElementById("jk-n-email-to").value.trim(),
          ntfyEnabled: document.getElementById("jk-n-ntfy-en").value === "true",
          ntfyTopic: document.getElementById("jk-n-ntfy-topic").value.trim(),
          telegramEnabled: document.getElementById("jk-n-tg-en").value === "true",
          telegramBotToken: document.getElementById("jk-n-tg-token").value.trim(),
          telegramChatId: document.getElementById("jk-n-tg-chat").value.trim(),
          discordEnabled: document.getElementById("jk-n-dc-en").value === "true",
          discordWebhookUrl: document.getElementById("jk-n-dc-url").value.trim(),
        };
      }

      const btnNotifySave = document.getElementById("jk-n-save");
      if (btnNotifySave) {
        btnNotifySave.addEventListener("click", async () => {
          const r = await api("/admin/notify-settings", {
            method: "POST",
            body: JSON.stringify(gatherNotifyPayload()),
          });
          if (r.ok) {
            applyState(r.data.state, false);
            draw();
            const chs = r.data.notifyChannels || [];
            showToast(chs.length ? `บันทึกสำเร็จ! ช่องทางที่เปิดอยู่: ${chs.join(", ")}` : "บันทึกการตั้งค่าแจ้งเตือนแล้ว", 4500);
          } else {
            showToast(r.data?.message || "บันทึกไม่สำเร็จ");
          }
        });
      }

      async function runNotifyTest(channel, btnEl) {
        if (!btnEl) return;
        const orig = btnEl.textContent;
        btnEl.disabled = true; btnEl.textContent = "กำลังส่งทดสอบ...";
        const r = await api("/admin/test-notify", {
          method: "POST",
          body: JSON.stringify(Object.assign({ channel }, gatherNotifyPayload())),
        });
        const sum = r.data?.summary || {};
        const parts = Object.entries(sum).map(([k, v]) => `${k}: ${v.sent ? "✓ ส่งสำเร็จ" : "✕ " + (v.reason || "ไม่สำเร็จ")}`);
        showToast(parts.join(" | ") || (r.ok ? "ส่งสำเร็จ!" : "ส่งไม่สำเร็จ"), 6000);
        btnEl.disabled = false; btnEl.textContent = orig;
      }

      const testBtns = [
        ["jk-n-test-email", "email"],
        ["jk-n-test-ntfy", "ntfy"],
        ["jk-n-test-tg", "telegram"],
        ["jk-n-test-dc", "discord"],
        ["jk-n-test-all", "all"],
      ];
      for (const [id, ch] of testBtns) {
        const bEl = document.getElementById(id);
        if (bEl) bEl.addEventListener("click", () => runNotifyTest(ch, bEl));
      }
    }

    draw();
  }

  function closeModal() {
    if (modalHostEl) modalHostEl.innerHTML = "";
  }

  /* ------------------------------------------------------------------------
     Render Sections
     ------------------------------------------------------------------------ */
  function setClassicMode(enabled) {
    state.classicMode = !!enabled;
    if (rootEl) rootEl.classList.toggle("hidden", state.classicMode);
    if (returnBarEl) returnBarEl.classList.toggle("visible", state.classicMode);
    if (checkoutBarEl && state.classicMode) checkoutBarEl.classList.remove("visible");
  }

  function renderHero() {
    const d = state.data;
    if (!d) return "";
    const b = getBangkokParts();
    const curSlot = getSlot(b.dateStr, b.hour);
    const myWin = getMyCurrentWindow();
    const myUpcoming = getMyUpcomingBookings();
    const price = Number(d.settings?.pricePerHour || 0);
    const gameName = d.catalog?.defaultGameTitle || "GTA VI";

    const pcPill = IS_CLOUD_MODE
      ? (d.hostOnline
          ? `<span class="jk-pc-pill on"><span class="jk-pc-dot"></span>PC พร้อมเล่น</span>`
          : `<span class="jk-pc-pill off"><span class="jk-pc-dot"></span>PC พักอยู่ · จองล่วงหน้าได้ 7 วัน</span>`)
      : "";

    if (myWin) {
      const remainStr = formatMsHms(myWin.endMs - serverNow());
      const rangeStr = `${pad2(myWin.startHour)}:00 – ${pad2(myWin.endHour)}:00`;
      const pcOfflineForWin = IS_CLOUD_MODE && !d.hostOnline && !state.isAdmin;
      return `
        <section class="jk-hero ${pcOfflineForWin ? "pending" : "ready"}">
          <div class="jk-hero-row">
            <div class="jk-hero-main">
              <div class="jk-hero-badges">
                <span class="jk-pill ${pcOfflineForWin ? "amber" : "emerald"} jk-tnum">${pcOfflineForWin ? "ถึงเวลาจองของคุณแล้ว · รอเปิดเครื่อง" : `● ถึงเวลาเล่น · ${rangeStr} (${myWin.count} ชม.)`}</span>
                ${pcPill}
              </div>
              <h1 class="jk-hero-h1">${pcOfflineForWin ? `คิว ${esc(gameName)} พร้อมแล้ว` : `เข้าเล่น ${esc(gameName)} ได้ทันที`}</h1>
              <p class="jk-hero-p">เวลาคงเหลือ <strong id="jk-hero-remain" class="jk-tnum" style="color:${pcOfflineForWin ? "#fbbf24" : "#34d399"};">${remainStr}</strong> น. (ต่อเนื่องจน ${pad2(myWin.endHour)}:00 น.)</p>
            </div>
            <div class="jk-hero-cta">
              <button id="jk-btn-play-now" class="jk-btn-play" type="button">${pcOfflineForWin ? "↻ เช็กสถานะเครื่อง" : "▶ เข้าเล่นเกมเลย"}</button>
            </div>
          </div>
        </section>
      `;
    }

    const myPending = myUpcoming.find((x) => x.status === "PENDING");
    if (myPending) {
      return `
        <section class="jk-hero pending">
          <div class="jk-hero-row">
            <div class="jk-hero-main">
              <div class="jk-hero-badges">
                <span class="jk-pill amber">⏳ ส่งสลิปแล้ว · รอตรวจสอบ</span>
                ${pcPill}
              </div>
              <h1 class="jk-hero-h1">คิวของคุณ: ${formatDateLabel(myPending.date)} <span class="jk-tnum">${formatHourRange(myPending.hour)}</span></h1>
              <p class="jk-hero-p">เมื่ออนุมัติแล้ว ปุ่มเข้าเล่นเกมจะเปิดให้ทันที พร้อมแจ้งเตือนก่อนถึงคิว</p>
            </div>
            <div class="jk-hero-cta">
              <button id="jk-btn-cancel-mine" class="jk-btn-danger" data-bid="${esc(myPending.bookingId)}" type="button">ยกเลิกคิวนี้</button>
            </div>
          </div>
        </section>
      `;
    }

    if (!curSlot) {
      return `
        <section class="jk-hero ready">
          <div class="jk-hero-row">
            <div class="jk-hero-main">
              <div class="jk-hero-badges">
                <span class="jk-pill emerald jk-tnum">● ว่างตอนนี้ · ${formatHourRange(b.hour)}</span>
                ${pcPill}
              </div>
              <h1 class="jk-hero-h1">จองคิว ${esc(gameName)} <span class="jk-tnum jk-hero-price">${price > 0 ? `฿${price}/ชม.` : "ฟรี"}</span></h1>
              <p class="jk-hero-p">เลือกชั่วโมงว่างด้านล่าง · จองล่วงหน้าได้สูงสุด <strong>7 วัน</strong> · 6 ชม. <strong>฿${calculatePackagePrice(6, price).total}</strong> · 10 ชม. <strong>฿${calculatePackagePrice(10, price).total} + ฟรี 1 ชม.</strong></p>
            </div>
            <div class="jk-hero-cta">
              <button id="jk-btn-book-now" class="jk-btn-play" type="button">⚡ จองชั่วโมงนี้ (${price > 0 ? `฿${price}` : "ฟรี"})</button>
              ${state.isAdmin ? `<button id="jk-btn-admin-play" class="jk-btn-primary" type="button">▶ เล่นทันที (Admin)</button>` : ""}
            </div>
          </div>
        </section>
      `;
    }

    const nextFree = findNextFreeSlot();
    return `
      <section class="jk-hero busy">
        <div class="jk-hero-row">
          <div class="jk-hero-main">
            <div class="jk-hero-badges">
              <span class="jk-pill rose jk-tnum">● กำลังมีผู้เล่น · ${formatHourRange(b.hour)}</span>
              ${pcPill}
            </div>
            <h1 class="jk-hero-h1">${nextFree ? `ว่างถัดไป ${formatDateLabel(nextFree.date)} <span class="jk-tnum" style="color:#34d399;">${formatHourRange(nextFree.hour)}</span>` : "คิว 7 วันนี้เต็มทั้งหมด"}</h1>
            <p class="jk-hero-p">เลือกจองล่วงหน้าได้สูงสุด <strong>7 วัน</strong> จากแถบวันที่ด้านล่าง</p>
          </div>
          <div class="jk-hero-cta">
            ${nextFree ? `<button id="jk-btn-book-next" class="jk-btn-primary jk-tnum" data-date="${nextFree.date}" data-hour="${nextFree.hour}" type="button">จอง ${pad2(nextFree.hour)}:00 น.</button>` : ""}
            ${state.isAdmin ? `<button id="jk-btn-admin-play" class="jk-btn" type="button">▶ เล่น (Admin)</button>` : ""}
          </div>
        </div>
      </section>
    `;
  }

  function renderAdminBox() {
    if (!state.isAdmin || !state.data) return "";
    const d = state.data;
    const pendings = getPendingBookingsForAdmin();
    const activeList = Array.isArray(d.activeStreams) ? d.activeStreams : [];
    const curSlot = getSlot(d.today, d.currentHour);

    const warnings = [];
    if (!d.catalog || d.catalog.defaultHostId == null) {
      warnings.push("• <strong>ยังไม่ได้เชื่อมเครื่องเกม Sunshine</strong>: กด <strong>จัดการโฮสต์ (Classic)</strong> → เพิ่ม <code>127.0.0.1</code> → Pair PIN → กลับมากด <strong>ซิงค์เกม</strong>");
    }
    if (!d.bridgeReady) {
      warnings.push("• <strong>ยังไม่ได้ตั้งค่า Stream Bridge</strong>: กด <strong>ตั้งค่าร้าน & อีเมล</strong> → แท็บ <em>Stream Bridge</em> เพื่อให้สมาชิกเข้าเกมได้โดยไม่ต้องกรอกรหัส Moonlight");
    }
    if (!d.mailReady) {
      warnings.push("• <strong>Email OTP กำลังอยู่ในโหมดทดสอบ (Mock OTP)</strong>: แสดงรหัส OTP บนหน้าจอ — หากต้องการส่งเมลจริงฟรี ให้ใส่ Gmail App Password ในแท็บ <em>Email OTP (ฟรี)</em>");
    }

    const activeHtml = activeList.length > 0
      ? activeList.map((st) => `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(0,0,0,0.3);width:100%;">
            <div style="font-size:13px;">
              <strong>${esc(st.displayName)}</strong> • เล่น ${esc(st.gameTitle)} <span class="jk-tnum" style="color:var(--jk-text-3);">(รอบ ${pad2(st.bookingHour)}:00)</span>
            </div>
            <button class="jk-btn-kill jk-adm-kick-one" data-spid="${esc(st.id)}" type="button">🛑 บังคับเตะออกจากห้อง (Force Kick)</button>
          </div>
        `).join("")
      : `<div style="font-size:12.5px;color:#fda4af;">
           <strong>Admin Fail-Safe Kill Switch:</strong> ${curSlot ? `รอบปัจจุบันมีผู้จองชื่อ <strong>${esc(curSlot.playerName)}</strong>` : "ไม่มีลูกค้าค้างในห้องสตรีมขณะนี้"} — ใช้กดบังคับตัดสตรีมทันทีหากระบบ Auto-Disconnect ผิดพลาด
         </div>
         <button id="jk-adm-force-kick-all" class="jk-btn-kill" type="button">🛑 บังคับตัดการเชื่อมต่อทั้งหมด (Force Kick)</button>`;

    const pendingCards = pendings.map((p) => {
      const isOp = p.paymentMethod === "OHNPAY";
      const opBadge = isOp
        ? p.ohnpayStatus === "REVIEW"
          ? `<div style="margin-top:4px;font-size:12px;color:#fda4af;font-weight:700;">⚠️ OhnPay: สลิปจริงแต่ยอดไม่ตรง (โอน ฿${esc(p.ohnpayPaidAmount || "?")} / ต้องชำระ ฿${p.amount})${p.ohnpaySenderName ? ` · จาก ${esc(p.ohnpaySenderName)}` : ""}</div>`
          : `<div style="margin-top:4px;font-size:12px;color:#7dd3fc;font-weight:600;">💳 OhnPay (${esc(p.ohnpayStatus || "PENDING")})${p.ohnpayReference ? ` · Ref: ${esc(p.ohnpayReference)}` : " · รอลูกค้าชำระ/กำลังตรวจสอบ"}</div>`
        : "";
      return `
      <div class="jk-pending-card">
        <div>
          <div style="font-weight:800;font-size:14px;">${esc(p.playerName)} ${p.email ? `<span style="color:var(--jk-text-3);font-weight:500;font-size:12px;">(${esc(p.email)})</span>` : ""}</div>
          <div class="jk-tnum" style="font-size:12px;color:#fcd34d;margin-top:3px;">${formatThaiDate(p.date)} • ${p.hours.map(formatHourRange).join(", ")} • <strong>฿${p.amount}</strong></div>
          ${opBadge}
        </div>
        ${p.slipDataUrl
          ? `<img src="${p.slipDataUrl}" class="jk-slip-thumb" alt="Slip" onclick="window.open(this.src,'_blank')">`
          : p.hasSlip
          ? `<button class="jk-btn jk-adm-view-slip" data-bid="${esc(p.bookingId)}" style="font-size:12px !important;padding:6px 10px !important;" type="button">🖼 ดูรูปสลิป</button>`
          : isOp
          ? `<div style="font-size:12px;color:#7dd3fc;">ตรวจผ่าน OhnPay</div>`
          : `<div style="font-size:12px;color:var(--jk-text-3);">ไม่มีรูปสลิปแนบ</div>`}
        <div style="display:flex;gap:8px;">
          <button class="jk-btn-play jk-adm-approve" data-bid="${esc(p.bookingId)}" style="flex:1;padding:8px 12px !important;font-size:13px !important;" type="button">✓ อนุมัติ</button>
          <button class="jk-btn-danger jk-adm-reject" data-bid="${esc(p.bookingId)}" style="flex:1;" type="button">✕ ปฏิเสธ</button>
        </div>
      </div>
    `;
    }).join("");

    const notifyChannels = Array.isArray(d.notifyChannels) ? d.notifyChannels : [];
    const notifPerm = "Notification" in window ? Notification.permission : "unsupported";

    const pendingBannerList = pendings.map((p) =>
      `<div style="font-size:13.5px;color:#fff7ed;margin-top:4px;">• <strong>${esc(p.playerName)}</strong> · ${formatDateLabel(p.date)} <span class="jk-tnum" style="color:#6ee7b7;font-weight:700;">${p.hours.map(formatHourRange).join(", ")}</span> · <span class="jk-tnum" style="color:#fde047;font-weight:700;">฿${p.amount}</span></div>`
    ).join("");

    const pendingBanner = pendings.length > 0
      ? `<div class="jk-pending-alert-banner">
           <div>
             <div style="font-size:15.5px;font-weight:700;color:#fef3c7;">🚨 มีลูกค้าจองคิวรอตรวจสลิป ${pendings.length} รายการ!</div>
             ${pendingBannerList}
           </div>
           <button id="jk-adm-test-sound" class="jk-btn" style="background:rgba(0,0,0,0.35) !important;border-color:rgba(251,191,36,0.5) !important;white-space:nowrap;" type="button">🔊 ทดสอบเสียงเตือน</button>
         </div>`
      : "";

    return `
      ${pendingBanner}
      <section class="jk-admin-box">
        <div class="jk-admin-head">
          <div class="jk-admin-title">⚙ Admin Dashboard • สมาชิกทั้งหมด ${d.memberCount || 0} คน • เกมหลัก: ${esc(d.catalog?.defaultGameTitle || "ยังไม่ซิงค์")}</div>
          <div class="jk-admin-btns">
            <button id="jk-adm-assign" class="jk-btn-play" style="padding:8px 14px !important;font-size:13px !important;" type="button">➕ ลงคิว / ยืนยันให้ลูกค้า</button>
            <button id="jk-adm-coupons" class="jk-btn" style="border-color:rgba(34,211,238,0.45) !important;color:#67e8f9 !important;" type="button">🎟 โค้ดส่วนลด</button>
            <button id="jk-adm-members" class="jk-btn" type="button">👥 ประวัติสมาชิก (${d.memberCount || 0})</button>
            <button id="jk-adm-notify" class="jk-btn-amber" type="button">🔔 แจ้งเตือนเข้ามือถือ</button>
            <button id="jk-adm-test-sound-main" class="jk-btn" style="border-color:rgba(251,191,36,0.5) !important;color:#fde68a !important;" type="button">🔊 ทดสอบเสียงดัง (7.5 วิ)</button>
            <button id="jk-adm-sound-toggle" class="jk-btn" type="button">${state.adminSoundEnabled ? "🔊 เสียงเตือนเว็บ: เปิด" : "🔇 เสียงเตือนเว็บ: ปิด"}</button>
            ${notifPerm === "default" ? `<button id="jk-adm-browser-notif" class="jk-btn" type="button">📲 เปิด Pop-up เตือนจอ</button>` : ""}
            <button id="jk-adm-settings" class="jk-btn-primary" style="padding:8px 14px !important;font-size:13px !important;" type="button">ตั้งค่าร้าน & อีเมล OTP</button>
            ${IS_CLOUD_MODE
              ? `<a href="/admin" class="jk-btn" style="text-decoration:none;display:inline-flex;align-items:center;">🚦 สวิตช์คิวเต็ม</a>`
              : `<button id="jk-adm-sync" class="jk-btn" type="button">↻ ซิงค์เกม</button>
                 <button id="jk-adm-classic" class="jk-btn" type="button">จัดการโฮสต์ (Classic)</button>
                 <button id="jk-adm-users" class="jk-btn" type="button">Moonlight Admin</button>`}
          </div>
        </div>

        <div class="jk-notify-status-strip">
          <div>
            <strong>📲 แจ้งเตือนสลิปเข้ามือถืออัตโนมัติ:</strong>
            ${notifyChannels.length > 0
              ? `<span style="color:#6ee7b7;font-weight:700;">เปิดใช้งานอยู่ (${notifyChannels.map(esc).join(" + ")})</span>`
              : `<span style="color:#fbbf24;">ยังไม่ได้เปิดช่องทางแจ้งเตือนเข้ามือถือ</span>`}
            <div style="font-size:12px;color:#94a3b8;margin-top:3px;">⏰ เตือนแอดมิน &amp; ลูกค้าก่อนถึงคิว 10 นาที ทำงานอัตโนมัติทุกครั้งที่เว็บถูกเปิดหรือคอมส่งสัญญาณ · ตั้งฟรี <code>cron-job.org</code> ยิง <code>https://jkhub.duckdns.org/api/jkhub/cron/reminders</code> ทุก 2 นาทีเพื่อเตือน 24 ชม. แม้ไม่มีคนเปิดเว็บ</div>
          </div>
          <button id="jk-adm-notify-quick" class="jk-btn" style="padding:5px 11px !important;font-size:12px !important;" type="button">ตั้งค่า / ทดสอบส่งเข้ามือถือ</button>
        </div>

        <div class="jk-failsafe-bar">${activeHtml}</div>
        ${warnings.length ? `<div class="jk-warn-strip">${warnings.join("<br>")}</div>` : ""}
        ${pendings.length ? `<div style="margin-top:14px;font-size:13px;font-weight:800;color:#fcd34d;">🔔 รายการรอตรวจสลิป (${pendings.length} รายการ)</div><div class="jk-pending-list">${pendingCards}</div>` : ""}
      </section>
    `;
  }

  function renderTimetable() {
    const d = state.data;
    if (!d) return "";
    const b = getBangkokParts();
    const dates = getAvailableDates();
    const curDate = dates.includes(state.selectedDate) ? state.selectedDate : d.today;
    const price = Number(d.settings?.pricePerHour || 0);
    const stats = getDayStats(curDate);
    const cells = [];

    for (let h = 0; h < 24; h++) {
      const slot = getSlot(curDate, h);
      const isNow = curDate === b.dateStr && h === b.hour;
      const isPast = curDate === b.dateStr && h < b.hour;
      const isSelected = state.selectedHours.includes(h);

      let cls = "free";
      let statusText = "ว่าง";
      let rightBadge = price > 0 ? `<span class="jk-price-badge jk-tnum">฿${price}</span>` : `<span class="jk-price-badge">ฟรี</span>`;

      if (isNow) rightBadge = `<span class="jk-now-badge">ตอนนี้</span>`;

      if (isPast) {
        cls = "past";
        statusText = "เลยเวลา";
        rightBadge = "";
      } else if (slot) {
        const mine = isSlotMine(slot);
        if (mine && (slot.status === "CONFIRMED" || slot.status === "PLAYING")) {
          cls = "mine";
          statusText = isNow ? "▶ เข้าเล่นเลย" : "★ คิวของคุณ";
          rightBadge = "";
        } else if (slot.status === "PENDING") {
          cls = "pending";
          statusText = mine ? "รอตรวจสลิป" : "รอตรวจสอบ";
          rightBadge = state.isAdmin ? `<span class="jk-slot-owner">${esc(slot.playerName)}</span>` : "";
        } else {
          cls = "booked";
          statusText = slot.status === "PLAYING" ? "กำลังเล่น" : "จองแล้ว";
          rightBadge = `<span class="jk-slot-owner">${esc(slot.playerName)}</span>`;
        }
      } else if (isSelected) {
        cls = "free selected";
        statusText = "✓ เลือกแล้ว";
        rightBadge = price > 0 ? `<span class="jk-price-badge jk-tnum sel">฿${price}</span>` : "";
      }

      cells.push(`
        <button type="button" class="jk-slot ${cls} ${isNow ? "is-now" : ""}" data-hour="${h}" data-state="${cls.split(" ")[0]}">
          <div class="jk-slot-top">
            <span class="jk-slot-time jk-tnum">${pad2(h)}:00</span>
            <span class="jk-slot-end jk-tnum">– ${pad2((h + 1) % 24)}:00</span>
            ${rightBadge}
          </div>
          <div class="jk-slot-status">
            <span class="jk-st-dot"></span>
            <span>${statusText}</span>
          </div>
        </button>
      `);
    }

    const dayTabsHtml = dates.map((dt) => {
      const ds = getDayStats(dt);
      const isToday = dt === d.today;
      const isTomorrow = dt === d.tomorrow;
      const topLbl = isToday ? "วันนี้" : isTomorrow ? "พรุ่งนี้" : getThaiWeekdayShort(dt);
      return `
        <button class="jk-day-pill ${curDate === dt ? "active" : ""}" data-tab-date="${dt}" type="button">
          <span class="jk-dp-top">${topLbl}</span>
          <span class="jk-dp-date jk-tnum">${formatThaiDate(dt)}</span>
          <span class="jk-dp-free jk-tnum ${ds.free === 0 ? "full" : ""}">${ds.free > 0 ? `ว่าง ${ds.free}` : "เต็ม"}</span>
        </button>
      `;
    }).join("");

    return `
      <section class="jk-board">
        <div class="jk-board-head">
          <div>
            <h2 class="jk-section-title">เลือกวันและเวลาที่ต้องการเล่น</h2>
            <div class="jk-section-sub jk-tnum">${formatDateLabel(curDate)} (${formatThaiDate(curDate)}) · ว่าง <b style="color:#34d399;">${stats.free}</b> ชม. · จองแล้ว <b style="color:#fb7185;">${stats.booked}</b> ชม.</div>
          </div>
          <div class="jk-legend">
            <span class="jk-leg-item"><span class="jk-leg-dot free"></span>ว่าง</span>
            <span class="jk-leg-item"><span class="jk-leg-dot mine"></span>คิวของคุณ</span>
            <span class="jk-leg-item"><span class="jk-leg-dot pending"></span>รอตรวจ</span>
            <span class="jk-leg-item"><span class="jk-leg-dot booked"></span>จองแล้ว</span>
            <span class="jk-leg-item"><span class="jk-leg-dot past"></span>เลยเวลา</span>
          </div>
        </div>

        <div class="jk-day-strip" role="tablist" aria-label="เลือกวันจองล่วงหน้า 7 วัน">
          ${dayTabsHtml}
        </div>

        <div class="jk-promo-bar jk-tnum">
          <div class="jk-promo-items">
            <span class="jk-pp">1–5 ชม. <b>฿${price}/ชม.</b></span>
            <span class="jk-pp save">6 ชม. <b>฿${calculatePackagePrice(6, price).total}</b></span>
            <span class="jk-pp best">10 ชม. <b>฿${calculatePackagePrice(10, price).total} + ฟรี 1 ชม.</b></span>
          </div>
          ${state.member ? `<span class="jk-pp pass">🎫 สะสม <b>${Number(state.member.loyaltyHours || 0)}/10</b> ชม.${Number(state.member.freeHours || 0) > 0 ? ` · 🎁 ฟรี <b>${Number(state.member.freeHours)}</b> ชม.` : ""}</span>` : ""}
        </div>

        <div class="jk-slot-grid">${cells.join("")}</div>
      </section>
    `;
  }

  function renderJoyKeyHubTeaser() {
    return `
      <section class="jk-jkh-teaser" aria-label="JoyKeyHub PC Companion App">
        <div class="jk-jkh-teaser-left">
          <img class="jk-jkh-teaser-thumb" src="/assets/jkh-no-controller.jpg" alt="JoyKeyHub ไม่ต้องมีจอยก็เล่นได้" loading="lazy">
          <div>
            <div class="jk-jkh-teaser-tag">JoyKeyHub · ฟรีสำหรับลูกค้า</div>
            <h3 class="jk-jkh-teaser-h3">เล่นด้วยคีย์บอร์ด + เมาส์ได้ ไม่ต้องมีจอย</h3>
            <p class="jk-jkh-teaser-p">พร้อมโหมดขับรถ [F2] · โหมดจับตัวอักษร [F6] · ผังปุ่มโปร่งใส [F8]</p>
          </div>
        </div>
        <div class="jk-jkh-teaser-actions">
          <a class="jk-teaser-primary" href="${JOYKEYHUB_URL}">ดูรายละเอียด →</a>
          <a id="jk-teaser-dl" class="jk-teaser-dl" href="/api/jkhub/download/JoyKeyHub.exe" download="JoyKeyHub.exe">⬇ โหลดฟรี</a>
        </div>
      </section>
    `;
  }

  function updateCheckoutBar() {
    if (!checkoutBarEl || !state.data) return;
    if (state.classicMode || state.selectedHours.length === 0) {
      checkoutBarEl.classList.remove("visible");
      return;
    }
    const hrs = [...state.selectedHours].sort((a, b) => a - b);
    const pricing = calculatePackagePrice(hrs.length, state.data.settings?.pricePerHour);
    const total = pricing.total;
    const label = hrs.length <= 4 ? hrs.map((h) => `${pad2(h)}:00`).join(", ") : `${pad2(hrs[0])}:00–${pad2((hrs[hrs.length - 1] + 1) % 24)}:00`;
    const memberFree = state.member ? Math.max(0, Number(state.member.freeHours || 0)) : 0;
    const canRedeemFree = memberFree >= 1 && hrs.length === 1;
    const promoNote = pricing.bonusFreeHours > 0
      ? ` • ${pricing.tierLabel} (ประหยัด ฿${pricing.savings}) • 🎁 แถมฟรี +${pricing.bonusFreeHours} ชม.!`
      : pricing.savings > 0
      ? ` • ${pricing.tierLabel} (ประหยัด ฿${pricing.savings})`
      : "";
    checkoutBarEl.innerHTML = `
      <div>
        <div class="jk-tnum" style="font-size:14.5px;font-weight:800;color:#fff;">เลือกแล้ว ${hrs.length} ชั่วโมง (${label})</div>
        <div class="jk-tnum" style="font-size:12.5px;color:#34d399;font-weight:700;">ยอดรวม ฿${total}${pricing.savings > 0 ? ` <span style="text-decoration:line-through;color:#94a3b8;font-weight:500;">฿${pricing.regularTotal}</span>` : ""}${promoNote}</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end;">
        <button id="jk-ck-clear" class="jk-btn" type="button">ล้าง</button>
        ${canRedeemFree ? `<button id="jk-ck-free" style="padding:10px 15px !important;border-radius:11px !important;font-size:13.5px !important;font-weight:800 !important;background:linear-gradient(135deg,#fbbf24,#f59e0b) !important;color:#1f1603 !important;border:1px solid rgba(255,255,255,0.35) !important;cursor:pointer;" type="button">🎁 ใช้สิทธิ์ฟรี 1 ชม. (เข้าทันที)</button>` : ""}
        <button id="jk-ck-pay" class="jk-btn-play" style="padding:10px 18px !important;font-size:14px !important;" type="button">📱 สแกน QR จ่ายเงิน (฿${total}) →</button>
      </div>
    `;
    checkoutBarEl.classList.add("visible");

    document.getElementById("jk-ck-clear").addEventListener("click", () => {
      state.selectedHours = [];
      render();
      updateCheckoutBar();
    });
    const ckFreeBtn = document.getElementById("jk-ck-free");
    if (ckFreeBtn) {
      ckFreeBtn.addEventListener("click", () => redeemFreeHourSlot(state.selectedDate, hrs[0]));
    }
    document.getElementById("jk-ck-pay").addEventListener("click", () => {
      openBookingQrModal(state.selectedDate, state.selectedHours);
    });
  }

  function render() {
    if (!contentEl) return;
    const d = state.data;
    const b = getBangkokParts();
    const shopName = d?.settings?.shopName || "JKHub Cloud Gaming";

    contentEl.innerHTML = `
      <header class="jk-topbar">
        <div class="jk-topbar-in">
          <a class="jk-brand" href="${HOME_URL}" style="text-decoration:none;color:inherit;">
            <div class="jk-logo"><img src="/assets/jkhub-logo.png" alt="JOY KEY HUB Logo"></div>
            <div>
              <div class="jk-brand-title">${esc(shopName)}</div>
              <div class="jk-brand-meta">
                <span class="jk-live-dot" style="${state.sseConnected ? "" : "background:#fbbf24;box-shadow:none;"}"></span>
                <span>${IS_CLOUD_MODE ? `Cloud 24/7 • ${d?.hostOnline ? "PC ออนไลน์" : "PC พักอยู่"}` : (state.sseConnected ? `Real-time • ออนไลน์ ${d?.onlineClients || 1} คน` : "กำลังเชื่อมต่อ...")}</span>
              </div>
            </div>
          </a>

          <nav class="jk-top-links" aria-label="Main Navigation">
            <a class="jk-top-link" href="${HOME_URL}">หน้าหลัก</a>
            <a class="jk-top-link active" href="${SCHEDULE_URL}">ตารางจองคิว 24 ชม.</a>
            <a class="jk-top-link" href="${JOYKEYHUB_URL}">โปรแกรม JoyKeyHub</a>
          </nav>

          <div class="jk-nav-right">
            <div class="jk-clock-pill jk-tnum" id="jk-nav-clock">${pad2(b.hour)}:${pad2(b.minute)}:${pad2(b.second)} น.</div>
            ${state.isAdmin
              ? `<div class="jk-admin-chip">👑 แอดมิน (${esc(state.adminUser?.name || "admin")})</div>
                 <button id="jk-nav-adm-logout" class="jk-btn-danger" type="button">ออกจากระบบแอดมิน</button>`
              : state.member
              ? `<button id="jk-mem-history" class="jk-member-chip" style="cursor:pointer;" type="button" title="ดูประวัติการจองและสิทธิ์ 10+1">👤 ${esc(state.member.displayName)} · 📋 ประวัติ</button>
                 <button id="jk-mem-logout" class="jk-btn" type="button">ออกจากระบบ</button>`
              : `<button id="jk-mem-login" class="jk-btn-primary" style="padding:8px 14px !important;font-size:13px !important;" type="button">เข้าสู่ระบบ / สมัครสมาชิก</button>`}
          </div>
        </div>
      </header>

      <div class="jk-wrap">

        ${state.reminderBanner ? `
          <div class="jk-reminder-banner">
            <div>⏰ ${esc(state.reminderBanner.message)}</div>
            <button id="jk-rem-dismiss" class="jk-btn" type="button">รับทราบ</button>
          </div>
        ` : ""}

        ${renderHero()}
        ${renderAdminBox()}
        ${renderTimetable()}
        ${renderJoyKeyHubTeaser()}

        <footer class="jk-footer">
          <span>${esc(shopName)} • ตั้งค่าภาพ, Ping/FPS และเต็มจอได้ที่ปุ่ม ⚙ ตั้งค่า ด้านบนเมื่อเข้าเล่นเกม</span>
          ${!state.isAdmin ? `<button id="jk-nav-admin" class="jk-footer-link" type="button">สำหรับผู้ดูแลร้าน (Admin)</button>` : ""}
        </footer>
      </div>
    `;

    wireEvents();
  }

  function wireEvents() {
    const btnTeaserDl = document.getElementById("jk-teaser-dl");
    if (btnTeaserDl) {
      btnTeaserDl.addEventListener("click", () => {
        showToast("กำลังเริ่มดาวน์โหลด JoyKeyHub.exe (71.2 MB) ลงเครื่องของคุณ...", 4000);
      });
    }

    const btnMemLogin = document.getElementById("jk-mem-login");
    if (btnMemLogin) btnMemLogin.addEventListener("click", () => openMemberAuthModal("login"));

    const btnMemHistory = document.getElementById("jk-mem-history");
    if (btnMemHistory) btnMemHistory.addEventListener("click", openMemberHistoryModal);

    const btnMemLogout = document.getElementById("jk-mem-logout");
    if (btnMemLogout) {
      btnMemLogout.addEventListener("click", async () => {
        await api("/auth/logout", { method: "POST", body: "{}" });
        state.member = null;
        await fetchFullState();
        showToast("ออกจากระบบสมาชิกแล้ว");
      });
    }

    const btnAdmin = document.getElementById("jk-nav-admin");
    if (btnAdmin) btnAdmin.addEventListener("click", openAdminLoginModal);

    const btnAdmLogout = document.getElementById("jk-nav-adm-logout");
    if (btnAdmLogout) {
      btnAdmLogout.addEventListener("click", async () => {
        const r = await api("/admin/logout", { method: "POST", body: "{}" });
        state.isAdmin = false; state.adminUser = null;
        if (r.ok && r.data?.state) applyState(r.data.state, false);
        else await fetchFullState();
        connectSSE();
        showToast("ออกจากระบบแอดมินแล้ว");
      });
    }

    const btnRemDismiss = document.getElementById("jk-rem-dismiss");
    if (btnRemDismiss) btnRemDismiss.addEventListener("click", () => { state.reminderBanner = null; render(); });

    const btnPlayNow = document.getElementById("jk-btn-play-now");
    if (btnPlayNow) btnPlayNow.addEventListener("click", () => enterStreamNow());

    const btnAdminPlay = document.getElementById("jk-btn-admin-play");
    if (btnAdminPlay) btnAdminPlay.addEventListener("click", () => enterStreamNow());

    const btnBookNow = document.getElementById("jk-btn-book-now");
    if (btnBookNow) btnBookNow.addEventListener("click", () => openBookingQrModal(getBangkokParts().dateStr, [getBangkokParts().hour]));

    const btnBookNext = document.getElementById("jk-btn-book-next");
    if (btnBookNext) btnBookNext.addEventListener("click", () => openBookingQrModal(btnBookNext.getAttribute("data-date"), [Number(btnBookNext.getAttribute("data-hour"))]));

    const btnCancelMine = document.getElementById("jk-btn-cancel-mine");
    if (btnCancelMine) {
      btnCancelMine.addEventListener("click", async () => {
        const r = await api("/cancel-booking", { method: "POST", body: JSON.stringify({ ticketId: myTicketId, bookingId: btnCancelMine.getAttribute("data-bid") }) });
        if (r.ok) { applyState(r.data.state); showToast("ยกเลิกการจองเรียบร้อย"); }
      });
    }

    contentEl.querySelectorAll("[data-tab-date]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedDate = btn.getAttribute("data-tab-date");
        state.selectedHours = [];
        render();
        updateCheckoutBar();
      });
    });

    contentEl.querySelectorAll(".jk-slot").forEach((el) => {
      el.addEventListener("click", async () => {
        const h = Number(el.getAttribute("data-hour"));
        const st = el.getAttribute("data-state");
        const b = getBangkokParts();
        const curDate = state.selectedDate || state.data.today;

        if (st === "past") return;
        if (st === "mine") {
          if (curDate === b.dateStr && h === b.hour) enterStreamNow();
          else showToast(`คิวของคุณคือ ${formatHourRange(h)} — ระบบจะแจ้งเตือนก่อนถึงคิว 10 นาที`);
          return;
        }
        if (st === "free") {
          const idx = state.selectedHours.indexOf(h);
          if (idx >= 0) state.selectedHours.splice(idx, 1);
          else {
            if (state.selectedHours.length >= 12) return showToast("เลือกได้สูงสุด 12 ชั่วโมงต่อครั้ง");
            state.selectedHours.push(h);
            const p = calculatePackagePrice(state.selectedHours.length, state.data?.settings?.pricePerHour);
            if (state.selectedHours.length === 6) {
              showToast(`🎉 เลือกครบ 6 ชม. ปรับเป็นแพ็ก ฿${p.total} (฿${p.effectiveRate}/ชม. ประหยัด ฿${p.savings}) ทันที!`, 3600);
            } else if (state.selectedHours.length === 10) {
              showToast(`🔥 เลือกครบ 10 ชม. ปรับเป็นแพ็ก ฿${p.total} (฿${p.effectiveRate}/ชม.) + รับสิทธิ์เล่นฟรี 1 ชม. ทันที!`, 4200);
            }
          }
          render();
          updateCheckoutBar();
          return;
        }
        if ((st === "booked" || st === "pending") && state.isAdmin) {
          if (confirm(`แอดมิน: ต้องการเตะผู้เล่นและเคลียร์ชั่วโมง ${formatHourRange(h)} ให้ว่างใช่ไหม?`)) {
            const r = await api("/admin/clear-slot", { method: "POST", body: JSON.stringify({ date: curDate, hour: h }) });
            if (r.ok) { applyState(r.data.state); showToast(`เคลียร์ชั่วโมง ${pad2(h)}:00 และตัดการเชื่อมต่อแล้ว`); }
          }
        }
      });
    });

    // Admin actions
    const btnAssign = document.getElementById("jk-adm-assign");
    if (btnAssign) btnAssign.addEventListener("click", openAdminAssignModal);

    const btnMembers = document.getElementById("jk-adm-members");
    if (btnMembers) btnMembers.addEventListener("click", openMembersHistoryModal);

    const btnCoupons = document.getElementById("jk-adm-coupons");
    if (btnCoupons) btnCoupons.addEventListener("click", openAdminCouponsModal);

    const btnNotify = document.getElementById("jk-adm-notify");
    if (btnNotify) btnNotify.addEventListener("click", () => openShopSettingsModal("notify"));

    const btnNotifyQuick = document.getElementById("jk-adm-notify-quick");
    if (btnNotifyQuick) btnNotifyQuick.addEventListener("click", () => openShopSettingsModal("notify"));

    const btnSoundToggle = document.getElementById("jk-adm-sound-toggle");
    if (btnSoundToggle) {
      btnSoundToggle.addEventListener("click", () => {
        unlockAdminAudio();
        state.adminSoundEnabled = !state.adminSoundEnabled;
        try { localStorage.setItem("jkhub_admin_sound", state.adminSoundEnabled ? "1" : "0"); } catch (_) {}
        if (state.adminSoundEnabled) playAdminSlipAlertSound("ทดสอบเสียง", 39);
        render();
        showToast(state.adminSoundEnabled ? "เปิดเสียงเตือนสลิปบนเว็บแล้ว" : "ปิดเสียงเตือนสลิปบนเว็บแล้ว");
      });
    }

    const btnBrowserNotif = document.getElementById("jk-adm-browser-notif");
    if (btnBrowserNotif && "Notification" in window) {
      btnBrowserNotif.addEventListener("click", async () => {
        const perm = await Notification.requestPermission();
        render();
        showToast(perm === "granted" ? "เปิดแจ้งเตือน Pop-up บนอุปกรณ์นี้แล้ว!" : "เบราว์เซอร์ไม่ได้อนุญาตแจ้งเตือน Pop-up", 3500);
      });
    }

    const btnTestSound = document.getElementById("jk-adm-test-sound");
    if (btnTestSound) {
      btnTestSound.addEventListener("click", () => {
        unlockAdminAudio();
        playAdminSlipAlertSound("ลูกค้าทดสอบ", 210, 7500);
      });
    }

    const btnTestSoundMain = document.getElementById("jk-adm-test-sound-main");
    if (btnTestSoundMain) {
      btnTestSoundMain.addEventListener("click", () => {
        unlockAdminAudio();
        playAdminSlipAlertSound("ลูกค้าทดสอบ", 210, 7500);
      });
    }

    document.querySelectorAll(".jk-adm-view-slip").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const bid = btn.dataset.bid;
        btn.textContent = "กำลังโหลด...";
        const r = await api(`/slip/${encodeURIComponent(bid)}`);
        if (!r.ok || !r.data?.slipDataUrl) {
          btn.textContent = "ไม่พบรูปสลิป";
          return showToast(r.data?.message || "ไม่พบรูปสลิปนี้");
        }
        btn.textContent = "🖼 ดูรูปสลิป";
        modalHostEl.innerHTML = `
          <div class="jk-modal-bg open" id="jk-slip-modal-bg">
            <div class="jk-modal" style="max-width:520px;">
              <div class="jk-modal-head">
                <div class="jk-modal-title">🧾 รูปสลิปโอนเงิน (${esc(bid)})</div>
                <button id="jk-m-close" class="jk-btn" type="button">✕</button>
              </div>
              <div class="jk-modal-body" style="text-align:center;">
                <img src="${r.data.slipDataUrl}" alt="Payment Slip" style="max-width:100%;max-height:70vh;border-radius:12px;border:1px solid var(--jk-border);">
              </div>
            </div>
          </div>
        `;
        document.getElementById("jk-m-close").addEventListener("click", closeModal);
        document.getElementById("jk-slip-modal-bg").addEventListener("click", (e) => {
          if (e.target.id === "jk-slip-modal-bg") closeModal();
        });
      });
    });

    const btnSet = document.getElementById("jk-adm-settings");
    if (btnSet) btnSet.addEventListener("click", () => openShopSettingsModal("shop"));

    const btnSync = document.getElementById("jk-adm-sync");
    if (btnSync) btnSync.addEventListener("click", () => syncCatalogFromMoonlight(false));

    const btnClassic = document.getElementById("jk-adm-classic");
    if (btnClassic) btnClassic.addEventListener("click", () => setClassicMode(true));

    const btnUsers = document.getElementById("jk-adm-users");
    if (btnUsers) btnUsers.addEventListener("click", () => { window.location.href = "/admin.html"; });

    const btnKickAll = document.getElementById("jk-adm-force-kick-all");
    if (btnKickAll) {
      btnKickAll.addEventListener("click", async () => {
        if (!confirm("ยืนยันบังคับตัดการเชื่อมต่อลูกค้าที่กำลังสตรีมและเคลียร์ชั่วโมงปัจจุบัน?")) return;
        const r = await api("/admin/force-kick", { method: "POST", body: JSON.stringify({ clearSlot: true, stopHostApp: false }) });
        if (r.ok) { applyState(r.data.state); showToast("ส่งสัญญาณ Force Kick และเคลียร์ห้องเรียบร้อย!"); }
      });
    }

    contentEl.querySelectorAll(".jk-adm-kick-one").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("บังคับตัดการเชื่อมต่อผู้เล่นคนนี้และยกเลิก Session ทันที?")) return;
        const r = await api("/admin/force-kick", { method: "POST", body: JSON.stringify({ streamPassId: btn.getAttribute("data-spid"), clearSlot: true }) });
        if (r.ok) { applyState(r.data.state); showToast("ตัดการเชื่อมต่อผู้เล่นเรียบร้อย!"); }
      });
    });

    contentEl.querySelectorAll(".jk-adm-approve").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const bid = btn.getAttribute("data-bid");
        if (bid) {
          state.seenConfirmedIds.add(bid);
          saveSeenSet(SEEN_CONFIRMED_KEY, state.seenConfirmedIds);
        }
        const r = await api("/admin/approve", { method: "POST", body: JSON.stringify({ bookingId: bid }) });
        if (r.ok) {
          applyState(r.data.state);
          showToast(
            r.data.customerEmailSent
              ? "อนุมัติแล้ว! ส่งอีเมลแจ้งลูกค้าเรียบร้อย ✓"
              : "อนุมัติแล้ว! สมาชิกเข้าเล่นเกมได้ทันที",
            4000
          );
        }
      });
    });

    contentEl.querySelectorAll(".jk-adm-reject").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const r = await api("/admin/reject", { method: "POST", body: JSON.stringify({ bookingId: btn.getAttribute("data-bid") }) });
        if (r.ok) { applyState(r.data.state); showToast("ปฏิเสธและคืนชั่วโมงว่างแล้ว"); }
      });
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  async function boot() {
    window.addEventListener("pointerdown", unlockAdminAudio, { once: true, passive: true });
    window.addEventListener("keydown", unlockAdminAudio, { once: true, passive: true });
    rootEl = document.createElement("div");
    rootEl.id = "jkhub-app";
    document.body.appendChild(rootEl);

    contentEl = document.createElement("div");
    contentEl.id = "jk-main-content";
    rootEl.appendChild(contentEl);

    checkoutBarEl = document.createElement("div");
    checkoutBarEl.id = "jk-checkout-bar";
    rootEl.appendChild(checkoutBarEl);

    modalHostEl = document.createElement("div");
    modalHostEl.id = "jk-modal-host";
    rootEl.appendChild(modalHostEl);

    returnBarEl = document.createElement("div");
    returnBarEl.id = "jkhub-return-bar";
    returnBarEl.innerHTML = `<button id="jkhub-return-btn" type="button">← กลับหน้าตาราง 24 ชม. & ซิงค์เกม</button>`;
    document.body.appendChild(returnBarEl);
    document.getElementById("jkhub-return-btn").addEventListener("click", async () => {
      setClassicMode(false);
      await syncCatalogFromMoonlight(false);
    });

    toastEl = document.createElement("div");
    toastEl.id = "jk-toast";
    document.body.appendChild(toastEl);

    await fetchFullState();
    connectSSE();
    if (state.isAdmin && !IS_CLOUD_MODE) syncCatalogFromMoonlight(true);
    const params = new URLSearchParams(window.location.search);
    if (!state.isAdmin && params.get("admin") === "1") {
      openAdminLoginModal();
    }
    if (params.get("ohnpay") === "return" && (params.get("bookingId") || params.get("transactionId"))) {
      const bid = params.get("bookingId") || params.get("orderId") || "";
      const tid = params.get("transactionId") || "";
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("ohnpay");
        cleanUrl.searchParams.delete("bookingId");
        cleanUrl.searchParams.delete("transactionId");
        cleanUrl.searchParams.delete("orderId");
        window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      } catch (_) {}

      (async () => {
        showToast("กำลังตรวจสอบสถานะการชำระเงินกับ OhnPay...", 4500);
        for (let attempt = 0; attempt < 8; attempt++) {
          const qs = new URLSearchParams();
          if (bid) qs.set("bookingId", bid);
          if (tid) qs.set("transactionId", tid);
          const r = await api(`/ohnpay/status?${qs.toString()}`);
          if (r.ok && r.data?.state) applyState(r.data.state);
          const st = r.data?.ohnpayStatus;
          if (r.data?.paid || r.data?.bookingStatus === "CONFIRMED") {
            playChime();
            const win = getMyCurrentWindow();
            if (win) {
              showToast("✅ ชำระเงินสำเร็จ! อนุมัติคิวแล้ว — กดเข้าห้องเกมได้เลย!", 6000);
            } else {
              showToast("✅ ชำระเงินสำเร็จ! อนุมัติคิวแล้ว ระบบจะแจ้งเตือนก่อนถึงคิว 10 นาที", 6500);
            }
            return;
          }
          if (st === "REVIEW") {
            showToast("⚠️ สลิปจริงแต่ยอดเงินไม่ตรง — แอดมินจะตรวจสอบให้เร็วที่สุด", 7000);
            return;
          }
          if (st === "EXPIRED" || st === "CANCELLED") {
            showToast("✕ รายการหมดเวลาหรือยกเลิกแล้ว คืนช่วงเวลาว่างให้แล้วครับ", 6000);
            return;
          }
          if (st === "VERIFYING") {
            showToast("⏳ OhnPay กำลังตรวจสอบสลิปกับธนาคาร กรุณารอสักครู่...", 4000);
            await new Promise((res) => setTimeout(res, 3500));
            continue;
          }
          // Still PENDING (customer returned before uploading slip)
          showToast("ยังไม่ได้รับยืนยันการโอนเงิน หากโอนและแนบสลิปแล้วรอสักครู่แล้วรีเฟรชหน้าเว็บครับ", 6000);
          return;
        }
      })();
    }

    let lastHour = getBangkokParts().hour;
    setInterval(() => {
      const b = getBangkokParts();
      const clockEl = document.getElementById("jk-nav-clock");
      if (clockEl) clockEl.textContent = `${pad2(b.hour)}:${pad2(b.minute)}:${pad2(b.second)} น.`;
      const remEl = document.getElementById("jk-hero-remain");
      const myWin = getMyCurrentWindow();
      if (remEl && myWin) remEl.textContent = formatMsHms(myWin.endMs - serverNow());
      if (b.hour !== lastHour) {
        lastHour = b.hour;
        fetchFullState();
      }
    }, 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
