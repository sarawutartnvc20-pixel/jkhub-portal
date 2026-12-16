import QRCode from "qrcode";

function crc16Ccitt(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(tag: string, val: string): string {
  return tag + String(val.length).padStart(2, "0") + val;
}

/**
 * Generates an EMVCo-compliant Thai PromptPay QR payload string.
 * Supports 10-digit Thai mobile numbers, 13-digit National ID / Tax ID, and 15-digit e-Wallet IDs.
 */
export function generatePromptPayPayload(
  rawId: string,
  amountThb?: number
): string | null {
  const digits = String(rawId || "").replace(/\D/g, "");
  if (!digits) return null;

  let subTag = "01";
  let target = digits;

  if (digits.length === 10 && digits.startsWith("0")) {
    subTag = "01";
    target = "0066" + digits.slice(1);
  } else if (digits.length === 11 && digits.startsWith("66")) {
    subTag = "01";
    target = "00" + digits;
  } else if (digits.length === 13) {
    subTag = "02";
    target = digits;
  } else if (digits.length === 15) {
    subTag = "03";
    target = digits;
  } else {
    return null;
  }

  const merchantInfo = tlv("00", "A000000677010111") + tlv(subTag, target);
  const amtNum = Number(amountThb);
  const hasAmt = Number.isFinite(amtNum) && amtNum > 0;

  let payload =
    tlv("00", "01") +
    tlv("01", hasAmt ? "12" : "11") +
    tlv("29", merchantInfo) +
    tlv("53", "764");

  if (hasAmt) {
    payload += tlv("54", amtNum.toFixed(2));
  }

  payload += tlv("58", "TH") + "6304";
  payload += crc16Ccitt(payload);
  return payload;
}

export async function generatePromptPayQrSvg(
  rawId: string,
  amountThb?: number
): Promise<string | null> {
  const payload = generatePromptPayPayload(rawId, amountThb);
  if (!payload) return null;
  try {
    return await QRCode.toString(payload, {
      type: "svg",
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    });
  } catch {
    return null;
  }
}

/**
 * Compresses a user-selected slip photo (JPG/PNG/HEIC) to a lightweight JPEG data URL
 * so it stays fast and small enough for Firestore and LocalStorage.
 */
export function compressSlipFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const renderImg = (img: HTMLImageElement, cleanup: () => void) => {
      try {
        const maxSide = 720;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (!w || !h) {
          cleanup();
          resolve(null);
          return;
        }
        if (w > maxSide || h > maxSide) {
          const scale = maxSide / Math.max(w, h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          cleanup();
          resolve(null);
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        cleanup();
        resolve(dataUrl);
      } catch {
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
        img.src = String(reader.result || "");
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };

    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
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
