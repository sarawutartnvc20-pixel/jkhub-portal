/* ==========================================================================
   JKHub × JoyKeyHub Page Interactions (v2):
   - Exact Web Port of KeyboardVisualBuilder.cs (GTA VI Keyboard + Mouse)
   - Pixel-aligned 80+ keycap hotspots + 7 mouse zones (LMB/RMB/W↑/M3/W↓/M5/M4)
   - Springy hover pop, Neon Pink/Gold press pulse, real keydown/keyup/mouse/wheel
   - Live Mode Switch (เดินเท้า [F1] / ขับรถ [F2]), Scroll Reveal & Sticky Dock
   ========================================================================== */
(function () {
  "use strict";

  const toastEl = document.getElementById("jkh-toast");
  let toastTimer = null;
  function showToast(msg, ms) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms || 3200);
  }

  /* 1. Scroll Reveal */
  const revEls = document.querySelectorAll(".rv");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.08 }
    );
    revEls.forEach((el) => io.observe(el));
  } else {
    revEls.forEach((el) => el.classList.add("in"));
  }

  /* 2. Animated Stat Numbers */
  const statEls = document.querySelectorAll("[data-count]");
  if (statEls.length && "IntersectionObserver" in window) {
    const sio = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          sio.unobserve(el);
          const target = Number(el.getAttribute("data-count") || 0);
          const unit = el.getAttribute("data-unit") || "";
          const start = performance.now();
          const dur = 650;
          function tick(now) {
            const p = Math.min(1, (now - start) / dur);
            const val = Math.round(target * (1 - Math.pow(1 - p, 3)));
            el.innerHTML = `${val}<em>${unit}</em>`;
            if (p < 1) requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
      },
      { threshold: 0.3 }
    );
    statEls.forEach((el) => sio.observe(el));
  }

  /* 3. Sticky Bottom Dock */
  const heroEl = document.getElementById("hero");
  const dockEl = document.getElementById("sticky-dock");
  if (heroEl && dockEl && "IntersectionObserver" in window) {
    const dio = new IntersectionObserver(
      (entries) => {
        dockEl.classList.toggle("show", !entries[0].isIntersecting);
      },
      { threshold: 0.05 }
    );
    dio.observe(heroEl);
  }

  /* ========================================================================
     4. Exact Web Port of JoyKeyHub KeyboardVisualBuilder.cs
     ======================================================================== */
  const kbLayer = document.getElementById("kb-keys-layer");
  const msLayer = document.getElementById("ms-keys-layer");
  const stageShell = document.getElementById("kb-stage-shell");
  const readoutEl = document.getElementById("tester-readout-text");

  // Map DOM KeyboardEvent.code -> JoyKeyHub canonical key ID
  const CODE_TO_KEY = {
    Escape: "Escape",
    F1: "F1", F2: "F2", F3: "F3", F4: "F4",
    F5: "F5", F6: "F6", F7: "F7", F8: "F8",
    F9: "F9", F10: "F10", F11: "F11", F12: "F12",
    Delete: "Delete", Home: "Home", End: "End",
    Backquote: "Oem3",
    Digit1: "D1", Digit2: "D2", Digit3: "D3", Digit4: "D4", Digit5: "D5",
    Digit6: "D6", Digit7: "D7", Digit8: "D8", Digit9: "D9", Digit0: "D0",
    Minus: "OemMinus", Equal: "OemPlus", Backspace: "Back",
    Tab: "Tab",
    KeyQ: "Q", KeyW: "W", KeyE: "E", KeyR: "R", KeyT: "T",
    KeyY: "Y", KeyU: "U", KeyI: "I", KeyO: "O", KeyP: "P",
    BracketLeft: "Oem4", BracketRight: "Oem6", Backslash: "Oem5",
    CapsLock: "Capital",
    KeyA: "A", KeyS: "S", KeyD: "D", KeyF: "F", KeyG: "G",
    KeyH: "H", KeyJ: "J", KeyK: "K", KeyL: "L",
    Semicolon: "Oem1", Quote: "Oem7", Enter: "Return",
    ShiftLeft: "LShift",
    KeyZ: "Z", KeyX: "X", KeyC: "C", KeyV: "V", KeyB: "B",
    KeyN: "N", KeyM: "M", Comma: "OemComma", Period: "OemPeriod", Slash: "Oem2",
    ShiftRight: "RShift",
    ControlLeft: "LControl", AltLeft: "LMenu", MetaLeft: "LWin",
    Space: "Space", AltRight: "RMenu", ControlRight: "RControl",
    ArrowUp: "Up", ArrowLeft: "Left", ArrowDown: "Down", ArrowRight: "Right",
    Numpad7: "NumPad7", Numpad8: "NumPad8", Numpad9: "NumPad9",
    Numpad4: "NumPad4", Numpad5: "NumPad5", Numpad6: "NumPad6",
    Numpad1: "NumPad1", Numpad2: "NumPad2", Numpad3: "NumPad3",
    Numpad0: "NumPad0",
  };

  // Exact GtaPresets.cs (1/4 Recommended) + Special Hotkeys
  const SPECIAL_KEYS = {
    F2: { pill: "DRIVE", ps: "โหมดขับรถ [F2]", note: "สลับโหมดขับรถครบ 10 ปุ่ม (กด F2 เพื่อสลับเดินเท้า/ขับรถ)", kind: "special" },
    F6: { pill: "SCAN", ps: "Auto Button Scan", note: "โหมดจับภาพปุ่ม — แปลปุ่มจอย △ ○ × □ เป็นตัวอักษรคีย์บอร์ดทับในเกมทันที", kind: "special" },
    F7: { pill: "MINI", ps: "Mini Guide Bar", note: "เปิด/ปิดแถบปุ่มย่อโปร่งใสคลิกทะลุมุมล่างหน้าจอ", kind: "special" },
    F8: { pill: "MAP", ps: "ผังใหญ่โปร่งใส", note: "เปิด/ปิดผังคีย์บอร์ดและจอยขนาดใหญ่กลางจอ", kind: "special" },
    F9: { pill: "PAUSE", ps: "พัก / เล่นต่อ", note: "คืนเมาส์และคีย์บอร์ดไปพิมพ์แชทหรือสลับหน้าต่างทันที", kind: "pause" },
    LMenu: { pill: "R-HOLD", ps: "Lockpick Assist", note: "กด Alt ค้าง — ล็อกแกน R ให้นิ่งสำหรับโหมดช่วยสะเดาะกุญแจ", kind: "special" },
  };

  const FOOT_BINDINGS = {
    W: { pill: "L↑", ps: "Left Stick ↑", note: "เดินหน้า (Walk Forward)" },
    S: { pill: "L↓", ps: "Left Stick ↓", note: "ถอยหลัง (Walk Back)" },
    A: { pill: "L←", ps: "Left Stick ←", note: "เดินซ้าย (Walk Left)" },
    D: { pill: "L→", ps: "Left Stick →", note: "เดินขวา (Walk Right)" },
    LButton: { pill: "R2", ps: "R2 Trigger", note: "ยิงปืน / โจมตี (Fire)" },
    RButton: { pill: "L2", ps: "L2 Trigger (ADS)", note: "เล็งปืน / ปรับความไวเมาส์อัตโนมัติ (Aim)" },
    MButton: { pill: "R1", ps: "R1 Bumper", note: "โต้ตอบ / หลบที่กำบัง (Interact / Cover)" },
    WheelUp: { pill: "△", ps: "△ Triangle", note: "ขึ้น / ลงรถ หรือ สลับอาวุธ" },
    WheelDown: { pill: "△", ps: "△ Triangle", note: "ขึ้น / ลงรถ หรือ สลับอาวุธ" },
    Space: { pill: "✕", ps: "✕ Cross", note: "กระโดด (Jump)" },
    Return: { pill: "✕", ps: "✕ Cross", note: "ยืนยัน / กระโดด" },
    LShift: { pill: "L3", ps: "L3 Stick Click", note: "วิ่งเร็ว (Sprint)" },
    F: { pill: "△", ps: "△ Triangle", note: "ขึ้น / ลงรถ (Enter / Exit Vehicle)" },
    R: { pill: "□", ps: "□ Square", note: "รีโหลดกระสุน / ต่อสู้ (Reload)" },
    X: { pill: "○", ps: "○ Circle", note: "ย่อตัว / ยกเลิก (Crouch)" },
    Back: { pill: "○", ps: "○ Circle", note: "ย่อตัว / ยกเลิก" },
    E: { pill: "R1", ps: "R1 Bumper", note: "โต้ตอบ / หลบที่กำบัง (Interact / Cover)" },
    Tab: { pill: "L1", ps: "L1 Bumper", note: "เก็บ / ชักอาวุธ (Weapon Wheel)" },
    Q: { pill: "L1", ps: "L1 Bumper", note: "เก็บ / ชักอาวุธ (Weapon Wheel)" },
    LControl: { pill: "R3", ps: "R3 Stick Click", note: "ย่อตัว / มองหลัง (Crouch / Look)" },
    C: { pill: "R3", ps: "R3 Stick Click", note: "ย่อตัว / มองหลัง (Crouch / Look)" },
    Up: { pill: "↑", ps: "D-Pad ↑", note: "เปิดมือถือ (Phone)" },
    B: { pill: "↑", ps: "D-Pad ↑", note: "เปิดมือถือ (Phone)" },
    Down: { pill: "↓", ps: "D-Pad ↓", note: "แผนที่ย่อ (Minimap)" },
    Z: { pill: "↓", ps: "D-Pad ↓", note: "แผนที่ย่อ (Minimap)" },
    Left: { pill: "←", ps: "D-Pad ←", note: "เปลี่ยนวิทยุ (Radio)" },
    N: { pill: "←", ps: "D-Pad ←", note: "เปลี่ยนวิทยุ (Radio)" },
    Right: { pill: "→", ps: "D-Pad →", note: "จุดระเบิด / ไฟหน้า (Detonate)" },
    T: { pill: "→", ps: "D-Pad →", note: "จุดระเบิด / ไฟหน้า (Detonate)" },
    Escape: { pill: "OPT", ps: "OPTIONS", note: "หยุดเกม (Pause Menu)" },
    OemComma: { pill: "OPT", ps: "OPTIONS", note: "หยุดเกม (Pause Menu)" },
    V: { pill: "TOUCH", ps: "TOUCHPAD", note: "เปลี่ยนมุมกล้อง / แผนที่" },
    M: { pill: "TOUCH", ps: "TOUCHPAD", note: "เปิดแผนที่ / แชร์" },
    Home: { pill: "PS", ps: "PS / Guide", note: "กลับหน้าหลักเครื่องคอนโซล" },
  };

  // Drive Mode [F2] overrides (exact 10 drive buttons from version.json!)
  const DRIVE_OVERRIDES = {
    W: { pill: "R2", ps: "R2 (คันเร่ง)", note: "เหยียบคันเร่งรถ (Gas)" },
    S: { pill: "L2", ps: "L2 (เบรก)", note: "เบรก / ถอยหลัง (Brake / Reverse)" },
    A: { pill: "L←", ps: "Left Stick ←", note: "เลี้ยวซ้าย (Steer Left)" },
    D: { pill: "L→", ps: "Left Stick →", note: "เลี้ยวขวา (Steer Right)" },
    Space: { pill: "R1", ps: "R1 (เบรกมือ)", note: "ดึงเบรกมือ / ดริฟต์ (Handbrake)" },
    E: { pill: "L3", ps: "L3 (แตร)", note: "บีบแตรรถ (Horn)" },
    Q: { pill: "←", ps: "D-Pad ←", note: "เปลี่ยนคลื่นวิทยุในรถ (Radio)" },
    RButton: { pill: "L1", ps: "L1 (เล็งบนรถ)", note: "เล็งปืนขณะขับรถ (Drive-by Aim)" },
    LButton: { pill: "R1", ps: "R1 (ยิงบนรถ)", note: "ยิงปืนขณะขับรถ (Drive-by Shoot)" },
    F: { pill: "△", ps: "△ Triangle", note: "ลงจากรถ (Exit Vehicle)" },
    C: { pill: "R3", ps: "R3 (มองหลัง)", note: "มองกระจกหลังขณะขับรถ (Look Back)" },
  };

  const PRETTY_NAMES = {
    Escape: "ESC", Back: "Backspace", Return: "Enter", Capital: "Caps Lock",
    LShift: "Left Shift", RShift: "Right Shift", LControl: "Left Ctrl", RControl: "Right Ctrl",
    LMenu: "Alt (ซ้าย)", RMenu: "Alt (ขวา)", LWin: "Windows", Space: "Spacebar",
    Oem3: "` / ~", OemMinus: "-", OemPlus: "=", Oem4: "[", Oem6: "]", Oem5: "\\",
    Oem1: ";", Oem7: "'", OemComma: ",", OemPeriod: ".", Oem2: "/",
    D1: "1", D2: "2", D3: "3", D4: "4", D5: "5", D6: "6", D7: "7", D8: "8", D9: "9", D0: "0",
    Up: "↑", Down: "↓", Left: "←", Right: "→",
    LButton: "คลิกซ้าย (LMB)", RButton: "คลิกขวา (RMB)", MButton: "คลิกกลาง (M3)",
    WheelUp: "ลูกกลิ้งขึ้น (W↑)", WheelDown: "ลูกกลิ้งลง (W↓)",
    XButton2: "ปุ่มข้างบน (M5)", XButton1: "ปุ่มข้างล่าง (M4)",
  };

  const keyEls = new Map();
  let activeMode = "foot";
  let selectedKey = "Space";
  const wheelTimers = new Map();

  function addKbKey(id, u1, u2, v1, v2, extraClass) {
    if (!kbLayer) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "vk-key" + (extraClass ? " " + extraClass : "");
    el.setAttribute("data-vk", id);
    el.style.left = u1 + "%";
    el.style.top = v1 + "%";
    el.style.width = (u2 - u1) + "%";
    el.style.height = (v2 - v1) + "%";
    el.innerHTML = `<span class="vk-pill"></span>`;
    wireKeyInteraction(el, id);
    kbLayer.appendChild(el);
    keyEls.set(id, el);
  }

  function addMouseZone(id, leftPct, topPct, wPct, hPct, hintCap, extraClass) {
    if (!msLayer) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "vk-key is-mouse " + (extraClass || "");
    el.setAttribute("data-vk", id);
    el.style.left = leftPct + "%";
    el.style.top = topPct + "%";
    el.style.width = wPct + "%";
    el.style.height = hPct + "%";
    el.innerHTML = `<span class="vk-cap">${hintCap}</span><span class="vk-pill"></span>`;
    wireKeyInteraction(el, id);
    msLayer.appendChild(el);
    keyEls.set(id, el);
  }

  function getMapping(id) {
    if (activeMode === "drive" && DRIVE_OVERRIDES[id]) {
      return Object.assign({ kind: "mapped" }, DRIVE_OVERRIDES[id]);
    }
    if (FOOT_BINDINGS[id]) {
      return Object.assign({ kind: "mapped" }, FOOT_BINDINGS[id]);
    }
    if (SPECIAL_KEYS[id]) return SPECIAL_KEYS[id];
    return null;
  }

  function showReadoutForKey(id) {
    if (!readoutEl) return;
    const nice = PRETTY_NAMES[id] || id;
    const m = getMapping(id);
    if (m) {
      const color = m.kind === "special" ? "#5ce1e6" : m.kind === "pause" ? "#ff73b9" : "#fbbf24";
      readoutEl.innerHTML = `<strong>[ ${nice} ]</strong> → <strong style="color:${color};">${m.ps}</strong> · ${m.note}`;
    } else {
      readoutEl.innerHTML = `<strong>[ ${nice} ]</strong> · ปุ่มว่าง (สามารถตั้งค่าเพิ่มเองในโปรแกรม JoyKeyHub ได้ทุกปุ่ม)`;
    }
  }

  function pulseKeyVisual(id, ms) {
    const el = keyEls.get(id);
    if (!el) return;
    el.classList.add("pressed");
    clearTimeout(wheelTimers.get(id));
    wheelTimers.set(
      id,
      setTimeout(() => el.classList.remove("pressed"), ms || 220)
    );
  }

  function selectKey(id) {
    if (selectedKey && keyEls.has(selectedKey)) {
      keyEls.get(selectedKey).classList.remove("selected");
    }
    selectedKey = id;
    if (keyEls.has(id)) keyEls.get(id).classList.add("selected");
    showReadoutForKey(id);
  }

  function wireKeyInteraction(el, id) {
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (id === "F2") {
        setMode(activeMode === "drive" ? "foot" : "drive");
      } else if (id === "F1") {
        setMode("foot");
      }
      el.classList.add("pressed");
      selectKey(id);
    });
    const release = () => el.classList.remove("pressed");
    el.addEventListener("pointerup", release);
    el.addEventListener("pointerleave", release);
    el.addEventListener("pointercancel", release);
  }

  function buildExactKeyboardAndMouse() {
    if (!kbLayer || !msLayer) return;
    const U = 4.835; // Exact 1u percentage width from KeyboardVisualBuilder.cs

    // Row 0: Function row (v = 10.2 .. 22.8)
    addKbKey("Escape", 2.65, 7.55, 10.2, 22.8);
    ["F1", "F2", "F3", "F4"].forEach((k, i) => addKbKey(k, 12.25 + i * U, 12.25 + (i + 1) * U - 0.12, 10.2, 22.8));
    ["F5", "F6", "F7", "F8"].forEach((k, i) => addKbKey(k, 34.05 + i * U, 34.05 + (i + 1) * U - 0.12, 10.2, 22.8));
    ["F9", "F10", "F11", "F12"].forEach((k, i) => addKbKey(k, 55.85 + i * U, 55.85 + (i + 1) * U - 0.12, 10.2, 22.8));
    addKbKey("Delete", 76.25, 81.0, 10.2, 22.8);
    addKbKey("Home", 81.09, 85.84, 10.2, 22.8);
    addKbKey("End", 85.92, 90.68, 10.2, 22.8);

    // Row 1: Number row (v = 26.6 .. 39.2)
    ["Oem3", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D0", "OemMinus", "OemPlus"].forEach((k, i) => {
      addKbKey(k, 2.65 + i * U, 2.65 + (i + 1) * U - 0.12, 26.6, 39.2);
    });
    addKbKey("Back", 65.5, 75.15, 26.6, 39.2);

    // Row 2: QWERTY row (v = 39.2 .. 51.8)
    addKbKey("Tab", 2.65, 9.8, 39.2, 51.8);
    ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "Oem4", "Oem6"].forEach((k, i) => {
      addKbKey(k, 9.9 + i * U, 9.9 + (i + 1) * U - 0.12, 39.2, 51.8);
    });
    addKbKey("Oem5", 67.92, 75.15, 39.2, 51.8);

    // Row 3: ASDF row (v = 51.8 .. 64.4)
    addKbKey("Capital", 2.65, 11.02, 51.8, 64.4);
    ["A", "S", "D", "F", "G", "H", "J", "K", "L", "Oem1", "Oem7"].forEach((k, i) => {
      addKbKey(k, 11.11 + i * U, 11.11 + (i + 1) * U - 0.12, 51.8, 64.4);
    });
    addKbKey("Return", 64.3, 75.15, 51.8, 64.4);

    // Row 4: ZXCV row (v = 64.4 .. 77.0)
    addKbKey("LShift", 2.65, 13.44, 64.4, 77.0);
    ["Z", "X", "C", "V", "B", "N", "M", "OemComma", "OemPeriod", "Oem2"].forEach((k, i) => {
      addKbKey(k, 13.53 + i * U, 13.53 + (i + 1) * U - 0.12, 64.4, 77.0);
    });
    addKbKey("RShift", 61.88, 70.25, 64.4, 77.0);

    // Row 5: Modifiers + Spacebar (v = 77.0 .. 89.6)
    addKbKey("LControl", 2.65, 8.6, 77.0, 89.6);
    addKbKey("LMenu", 8.69, 14.65, 77.0, 89.6);
    addKbKey("LWin", 14.74, 20.7, 77.0, 89.6);
    addKbKey("Space", 20.78, 50.82, 77.0, 89.6, "is-space");
    addKbKey("RMenu", 50.9, 55.65, 77.0, 89.6);
    addKbKey("RControl", 60.57, 65.32, 77.0, 89.6);

    // Inverted-T Arrows
    addKbKey("Up", 71.55, 76.28, 67.5, 80.0);
    addKbKey("Left", 66.71, 71.45, 80.1, 92.6);
    addKbKey("Down", 71.55, 76.28, 80.1, 92.6);
    addKbKey("Right", 76.38, 81.12, 80.1, 92.6);

    // Numpad
    addKbKey("NumPad7", 77.7, 82.44, 39.2, 51.8);
    addKbKey("NumPad8", 82.54, 87.28, 39.2, 51.8);
    addKbKey("NumPad9", 87.37, 92.11, 39.2, 51.8);
    addKbKey("NumPad4", 77.7, 82.44, 51.8, 64.4);
    addKbKey("NumPad5", 82.54, 87.28, 51.8, 64.4);
    addKbKey("NumPad6", 87.37, 92.11, 51.8, 64.4);
    addKbKey("NumPad1", 77.7, 82.44, 64.4, 77.0);
    addKbKey("NumPad2", 82.54, 87.28, 64.4, 77.0);
    addKbKey("NumPad3", 87.37, 92.11, 64.4, 77.0);
    addKbKey("NumPad0", 82.54, 87.28, 77.0, 89.6);

    // Exact Mouse Button Hotspots aligned onto mouse_gta6.png (382x749)
    addMouseZone("LButton", 8, 4, 36, 41, "LMB", "is-lmb");
    addMouseZone("RButton", 56, 4, 36, 41, "RMB", "is-rmb");
    addMouseZone("WheelUp", 36, 3, 28, 11, "W↑", "is-wheel");
    addMouseZone("MButton", 36, 15, 28, 11, "M3", "is-wheel");
    addMouseZone("WheelDown", 36, 27, 28, 11, "W↓", "is-wheel");
    addMouseZone("XButton2", -22, 33, 26, 13, "M5", "is-side");
    addMouseZone("XButton1", -22, 48, 26, 13, "M4", "is-side");
  }

  function refreshBadges() {
    for (const [id, el] of keyEls.entries()) {
      const m = getMapping(id);
      const pill = el.querySelector(".vk-pill");
      el.classList.remove("mapped", "special", "is-pause");
      if (id === "F2" && activeMode === "drive") {
        el.classList.add("pressed");
      } else if (id === "F2") {
        el.classList.remove("pressed");
      }

      if (m) {
        if (m.kind === "mapped") el.classList.add("mapped");
        else if (m.kind === "pause") { el.classList.add("special", "is-pause"); }
        else el.classList.add("special");
        if (pill) pill.textContent = m.pill;
        el.title = `${PRETTY_NAMES[id] || id} → ${m.ps} · ${m.note}`;
      } else {
        if (pill) pill.textContent = "";
        el.title = PRETTY_NAMES[id] || id;
      }
    }
    if (selectedKey && keyEls.has(selectedKey)) {
      keyEls.get(selectedKey).classList.add("selected");
    }
  }

  function setMode(mode) {
    activeMode = mode === "drive" ? "drive" : "foot";
    document.querySelectorAll("[data-test-mode]").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-test-mode") === activeMode);
    });
    refreshBadges();
    if (readoutEl) {
      readoutEl.innerHTML =
        activeMode === "drive"
          ? `<strong>โหมดขับรถ [F2] เปิดใช้งาน!</strong> · W=R2 คันเร่ง · S=L2 เบรก · Space=R1 เบรกมือ · ลองกดปุ่มจริงบนคีย์บอร์ด/เมาส์ได้เลย`
          : `<strong>โหมดเดินเท้า [F1]</strong> — ลองกด W, A, S, D, F, E, R, Space, F6, Alt หรือคลิกเมาส์บนภาพได้เลย!`;
    }
  }

  document.querySelectorAll("[data-test-mode]").forEach((tab) => {
    tab.addEventListener("click", () => setMode(tab.getAttribute("data-test-mode")));
  });

  buildExactKeyboardAndMouse();
  refreshBadges();

  // Live Physical Keyboard Press Animation (keydown / keyup)
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    const id = CODE_TO_KEY[e.code];
    if (!id) return;

    // Prevent scrolling on Space/Arrow keys ONLY when hardware tester is visible in viewport
    if (stageShell) {
      const r = stageShell.getBoundingClientRect();
      const inView = r.top < window.innerHeight && r.bottom > 0;
      if (inView && ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", "F1", "F2", "F6", "F8", "F9", "AltLeft"].includes(e.code)) {
        e.preventDefault();
      }
    }

    if (id === "F2" && !e.repeat) {
      setMode(activeMode === "drive" ? "foot" : "drive");
      return;
    }
    if (id === "F1" && !e.repeat) {
      setMode("foot");
      return;
    }

    const el = keyEls.get(id);
    if (el) el.classList.add("pressed");
    if (!e.repeat) selectKey(id);
  });

  window.addEventListener("keyup", (e) => {
    const id = CODE_TO_KEY[e.code];
    if (!id || (id === "F2" && activeMode === "drive")) return;
    const el = keyEls.get(id);
    if (el) el.classList.remove("pressed");
  });

  window.addEventListener("blur", () => {
    for (const [id, el] of keyEls.entries()) {
      if (id === "F2" && activeMode === "drive") continue;
      el.classList.remove("pressed");
    }
  });

  // Live Physical Mouse Button & Scroll Wheel Feedback inside the Hardware Stage!
  if (stageShell) {
    stageShell.addEventListener("mousedown", (e) => {
      if (e.target && e.target.closest && e.target.closest(".vk-key")) return;
      const map = { 0: "LButton", 1: "MButton", 2: "RButton", 3: "XButton1", 4: "XButton2" };
      const id = map[e.button];
      if (!id) return;
      if (e.button === 1 || e.button === 2) e.preventDefault();
      const el = keyEls.get(id);
      if (el) el.classList.add("pressed");
      selectKey(id);
    });

    window.addEventListener("mouseup", (e) => {
      const map = { 0: "LButton", 1: "MButton", 2: "RButton", 3: "XButton1", 4: "XButton2" };
      const id = map[e.button];
      if (id && keyEls.has(id)) keyEls.get(id).classList.remove("pressed");
    });

    stageShell.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      pulseKeyVisual("RButton", 260);
      selectKey("RButton");
    });

    stageShell.addEventListener(
      "wheel",
      (e) => {
        if (!e.target || !e.target.closest || !e.target.closest(".ms-stage-wrap")) return;
        e.preventDefault();
        const id = e.deltaY < 0 ? "WheelUp" : "WheelDown";
        pulseKeyVisual(id, 240);
        selectKey(id);
      },
      { passive: false }
    );
  }

  /* 5. Download Toasts & Copy SHA-256 */
  document.querySelectorAll("[data-dl-btn]").forEach((a) => {
    a.addEventListener("click", () => {
      showToast("กำลังเริ่มดาวน์โหลด JoyKeyHub.exe (71.2 MB) ลงเครื่องของคุณ...", 4000);
    });
  });

  const copyBtn = document.getElementById("copy-sha-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const sha = copyBtn.getAttribute("data-sha") || "";
      try {
        await navigator.clipboard.writeText(sha);
        showToast("คัดลอกค่า SHA-256 เรียบร้อยแล้ว!");
      } catch (_) {
        showToast("SHA-256: " + sha.slice(0, 24) + "...", 4000);
      }
    });
  }

  /* 6. Animated Mouse Cursor & Click Ripple for Setup Steps 01–04 */
  const cursorDemos = Array.from(document.querySelectorAll("[data-cursor-demo]"));
  if (cursorDemos.length && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const CURSOR_SVG =
      '<svg class="step-cursor" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M5 3l14 10-6.5 1.3L16 21l-2.6 1.2-3.5-6.6L5 20V3z" fill="#ffffff" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>' +
      "</svg>";

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    cursorDemos.forEach((box, boxIdx) => {
      const targets = Array.from(box.querySelectorAll("[data-step-target]")).sort(
        (a, b) => Number(a.dataset.stepTarget || 0) - Number(b.dataset.stepTarget || 0)
      );
      if (!targets.length) return;

      const wrap = document.createElement("div");
      wrap.innerHTML = CURSOR_SVG;
      const cursor = wrap.firstChild;
      const ripple = document.createElement("span");
      ripple.className = "step-cursor-ripple";
      box.appendChild(ripple);
      box.appendChild(cursor);

      let running = true;
      const moveCursorTo = (x, y, scale, instant) => {
        cursor.classList.toggle("pressing", Boolean(instant));
        cursor.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      };

      const fireRipple = (x, y, color) => {
        ripple.className = "step-cursor-ripple " + (color || "cyan");
        ripple.style.left = `${x}px`;
        ripple.style.top = `${y}px`;
        void ripple.offsetWidth;
        ripple.classList.add("pop");
      };

      const runLoop = async () => {
        await sleep(300 + boxIdx * 420);
        while (running) {
          const bw = box.clientWidth;
          const bh = box.clientHeight;
          if (!bw || !bh) {
            await sleep(500);
            continue;
          }
          // Start near bottom-right corner
          cursor.style.opacity = "0";
          moveCursorTo(bw - 34, bh - 24, 1, true);
          await sleep(160);
          cursor.style.opacity = "1";

          for (const el of targets) {
            const br = box.getBoundingClientRect();
            const tr = el.getBoundingClientRect();
            const tx = tr.left - br.left + Math.min(tr.width * 0.56, tr.width - 14);
            const ty = tr.top - br.top + tr.height * 0.52;

            // Glide cursor onto target
            moveCursorTo(tx, ty, 1, false);
            await sleep(720);
            el.classList.add("step-hover");

            // Click press down!
            moveCursorTo(tx, ty + 2, 0.78, true);
            el.classList.add("step-pressed");
            fireRipple(tx, ty, el.dataset.ripple || "cyan");
            await sleep(220);

            // Release click
            moveCursorTo(tx, ty, 1, true);
            await sleep(200);
            el.classList.remove("step-pressed", "step-hover");
            await sleep(360);
          }

          await sleep(950);
          cursor.style.opacity = "0";
          await sleep(520);
        }
      };

      runLoop();
    });
  }
})();
