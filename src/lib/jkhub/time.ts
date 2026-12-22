import type { PackagePricing } from "./types";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getBangkokParts(nowMs = Date.now()) {
  const d = new Date(nowMs + 7 * 3600 * 1000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return {
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

export function getDateStrOffset(daysOffset: number, nowMs = Date.now()): string {
  return getBangkokParts(nowMs + daysOffset * 86400 * 1000).dateStr;
}

export function slotStartEpochMs(dateStr: string, hour: number): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d, hour - 7, 0, 0, 0);
}

export function slotEndEpochMs(dateStr: string, hour: number): number {
  return slotStartEpochMs(dateStr, hour) + 3600 * 1000;
}

export function formatHourRangesLabel(hours: number[]): string {
  const sorted = [...(hours || [])].sort((a, b) => a - b);
  return sorted.map((h) => `${pad2(h)}:00–${pad2((h + 1) % 24)}:00`).join(", ");
}

export function calculatePackagePrice(
  hoursCount: number,
  basePricePerHour: number
): PackagePricing {
  const n = Math.max(0, Math.floor(Number(hoursCount) || 0));
  const base = Math.max(0, Number(basePricePerHour) || 0);
  if (base <= 0 || n === 0) {
    return {
      hours: n,
      total: 0,
      effectiveRate: 0,
      regularTotal: 0,
      savings: 0,
      bonusFreeHours: 0,
      tierLabel: "",
    };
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
  return {
    hours: n,
    total,
    effectiveRate,
    regularTotal,
    savings,
    bonusFreeHours,
    tierLabel,
  };
}
