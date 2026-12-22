function crc16Ccitt(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) crc = ((crc << 1) ^ 0x1021) & 0xffff;
      else crc = (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(tag: string, val: string): string {
  return tag + String(val.length).padStart(2, "0") + val;
}

export function generatePromptPayPayload(
  rawId: string,
  amountThb: number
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
  if (hasAmt) payload += tlv("54", amtNum.toFixed(2));
  payload += tlv("58", "TH") + "6304";
  payload += crc16Ccitt(payload);
  return payload;
}
