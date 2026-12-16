import { doc, getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { getFirestoreDb, isFirebaseConfigured } from "@/lib/firebase";

export type SlotStatus = "PENDING" | "CONFIRMED" | "PLAYING";

export interface BookingSlot {
  bookingId: string;
  ticketId: string;
  playerName: string;
  contact: string;
  date: string; // YYYY-MM-DD (Bangkok UTC+7)
  hour: number; // 0..23
  status: SlotStatus;
  amount: number;
  hoursCount: number;
  slipDataUrl: string | null;
  createdAt: number;
  source?: "portal" | "host";
}

export interface ShopSettings {
  shopName: string;
  pricePerHour: number;
  promptPayId: string;
  promptPayName: string;
  autoApprove: boolean;
}

export interface TimetableState {
  settings: ShopSettings;
  bookings: Record<string, Record<string, BookingSlot>>;
  updatedAt: number;
}

export interface SavedProfile {
  playerName: string;
  contact: string;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: "JKHub Cloud Gaming",
  pricePerHour: Number(process.env.NEXT_PUBLIC_PRICE_PER_HOUR || 39),
  promptPayId: (process.env.NEXT_PUBLIC_PROMPTPAY_ID || "0986566313").trim(),
  promptPayName: (process.env.NEXT_PUBLIC_PROMPTPAY_NAME || "JKHub").trim(),
  autoApprove: false,
};

const STORAGE_KEY = "jkhub_timetable_v1";
const TICKET_KEY = "jkhub_ticket_id_v1";
const PROFILE_KEY = "jkhub_customer_profile_v1";
const CHANNEL_NAME = "jkhub_timetable_sync_v1";
const FIRESTORE_COLLECTION = "jkhub_lobby";
const FIRESTORE_DOC_ID = "timetable_v1";

const THAI_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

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

export function formatThaiDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || !parts[1] || !parts[2]) return dateStr;
  return `${parts[2]} ${THAI_MONTHS[parts[1] - 1] || ""}`;
}

export function formatHourRange(hour: number): string {
  return `${pad2(hour)}:00–${pad2((hour + 1) % 24)}:00`;
}

export function maskContact(contact: string): string {
  const trimmed = contact.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) return "****";
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-2)}`;
}

export function createDefaultTimetableState(): TimetableState {
  return {
    settings: { ...DEFAULT_SHOP_SETTINGS },
    bookings: {},
    updatedAt: Date.now(),
  };
}

export function getOrCreateTicketId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(TICKET_KEY);
    if (existing && existing.length >= 8) return existing;
    const id = `tk_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    window.localStorage.setItem(TICKET_KEY, id);
    return id;
  } catch {
    return `tk_${Date.now().toString(36)}`;
  }
}

export function getSavedProfile(): SavedProfile {
  if (typeof window === "undefined") return { playerName: "", contact: "" };
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return { playerName: "", contact: "" };
    const parsed = JSON.parse(raw) as Partial<SavedProfile>;
    return {
      playerName: typeof parsed.playerName === "string" ? parsed.playerName : "",
      contact: typeof parsed.contact === "string" ? parsed.contact : "",
    };
  } catch {
    return { playerName: "", contact: "" };
  }
}

export function saveProfile(profile: SavedProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function getSlot(
  bookings: Record<string, Record<string, BookingSlot>>,
  dateStr: string,
  hour: number
): BookingSlot | null {
  return bookings?.[dateStr]?.[String(hour)] || null;
}

export function getDayStats(
  bookings: Record<string, Record<string, BookingSlot>>,
  dateStr: string,
  nowMs = Date.now()
): { free: number; booked: number; pending: number } {
  const b = getBangkokParts(nowMs);
  let free = 0;
  let booked = 0;
  let pending = 0;
  for (let h = 0; h < 24; h++) {
    const isPast = dateStr === b.dateStr && h < b.hour;
    if (isPast) continue;
    const slot = getSlot(bookings, dateStr, h);
    if (!slot) free++;
    else if (slot.status === "PENDING") pending++;
    else booked++;
  }
  return { free, booked: booked + pending, pending };
}

export function findNextFreeSlot(
  bookings: Record<string, Record<string, BookingSlot>>,
  nowMs = Date.now()
): { date: string; hour: number } | null {
  const today = getBangkokParts(nowMs);
  const tomorrow = getDateStrOffset(1, nowMs);

  for (let h = today.hour; h < 24; h++) {
    if (!getSlot(bookings, today.dateStr, h)) {
      return { date: today.dateStr, hour: h };
    }
  }
  for (let h = 0; h < 24; h++) {
    if (!getSlot(bookings, tomorrow, h)) {
      return { date: tomorrow, hour: h };
    }
  }
  return null;
}

export function pruneOldBookings(
  state: TimetableState,
  nowMs = Date.now()
): TimetableState {
  const yesterday = getDateStrOffset(-1, nowMs);
  const nextBookings: Record<string, Record<string, BookingSlot>> = {};
  for (const [dateStr, dayMap] of Object.entries(state.bookings || {})) {
    if (dateStr >= yesterday && dayMap && typeof dayMap === "object") {
      nextBookings[dateStr] = dayMap;
    }
  }
  return {
    settings: {
      ...DEFAULT_SHOP_SETTINGS,
      ...(state.settings || {}),
    },
    bookings: nextBookings,
    updatedAt: state.updatedAt || nowMs,
  };
}

export function bookHours(
  state: TimetableState,
  params: {
    ticketId: string;
    playerName: string;
    contact: string;
    date: string;
    hours: number[];
    slipDataUrl: string | null;
  }
): {
  ok: boolean;
  error?: string;
  nextState?: TimetableState;
  bookingId?: string;
  status?: SlotStatus;
} {
  const uniqueHours = Array.from(
    new Set(params.hours.filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))
  ).sort((a, b) => a - b);

  if (uniqueHours.length === 0) {
    return { ok: false, error: "กรุณาเลือกอย่างน้อย 1 ชั่วโมง" };
  }

  const now = Date.now();
  const b = getBangkokParts(now);

  for (const h of uniqueHours) {
    if (params.date === b.dateStr && h < b.hour) {
      return { ok: false, error: `ชั่วโมง ${formatHourRange(h)} เลยเวลาแล้ว` };
    }
    if (getSlot(state.bookings, params.date, h)) {
      return {
        ok: false,
        error: `ชั่วโมง ${formatHourRange(h)} ถูกจองไปแล้ว กรุณาเลือกชั่วโมงอื่น`,
      };
    }
  }

  const price = Math.max(0, Number(state.settings.pricePerHour || 0));
  const totalAmount = price * uniqueHours.length;
  const status: SlotStatus =
    price <= 0 || state.settings.autoApprove ? "CONFIRMED" : "PENDING";
  const bookingId = `bk_${now.toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const nextDay: Record<string, BookingSlot> = {
    ...(state.bookings[params.date] || {}),
  };

  uniqueHours.forEach((h, idx) => {
    nextDay[String(h)] = {
      bookingId,
      ticketId: params.ticketId,
      playerName: params.playerName.trim().slice(0, 32),
      contact: params.contact.trim().slice(0, 60),
      date: params.date,
      hour: h,
      status,
      amount: totalAmount,
      hoursCount: uniqueHours.length,
      // Store slip once on the first hour of the booking to keep document size tiny
      slipDataUrl: idx === 0 ? params.slipDataUrl : null,
      createdAt: now,
      source: "portal",
    };
  });

  const nextState: TimetableState = {
    settings: { ...state.settings },
    bookings: {
      ...state.bookings,
      [params.date]: nextDay,
    },
    updatedAt: now,
  };

  return { ok: true, nextState, bookingId, status };
}

export function approveBookingById(
  state: TimetableState,
  bookingId: string
): TimetableState {
  const nextBookings: Record<string, Record<string, BookingSlot>> = {};
  for (const [dateStr, dayMap] of Object.entries(state.bookings)) {
    const clonedDay: Record<string, BookingSlot> = {};
    for (const [hKey, slot] of Object.entries(dayMap)) {
      clonedDay[hKey] =
        slot.bookingId === bookingId ? { ...slot, status: "CONFIRMED" } : slot;
    }
    nextBookings[dateStr] = clonedDay;
  }
  return {
    ...state,
    bookings: nextBookings,
    updatedAt: Date.now(),
  };
}

export function rejectBookingById(
  state: TimetableState,
  bookingId: string
): TimetableState {
  const nextBookings: Record<string, Record<string, BookingSlot>> = {};
  for (const [dateStr, dayMap] of Object.entries(state.bookings)) {
    const clonedDay: Record<string, BookingSlot> = {};
    for (const [hKey, slot] of Object.entries(dayMap)) {
      if (slot.bookingId !== bookingId) {
        clonedDay[hKey] = slot;
      }
    }
    nextBookings[dateStr] = clonedDay;
  }
  return {
    ...state,
    bookings: nextBookings,
    updatedAt: Date.now(),
  };
}

export function clearSlotByHour(
  state: TimetableState,
  dateStr: string,
  hour: number
): TimetableState {
  const existingDay = state.bookings[dateStr];
  if (!existingDay || !existingDay[String(hour)]) return state;
  const clonedDay = { ...existingDay };
  delete clonedDay[String(hour)];
  return {
    ...state,
    bookings: {
      ...state.bookings,
      [dateStr]: clonedDay,
    },
    updatedAt: Date.now(),
  };
}

export interface PendingBookingGroup {
  bookingId: string;
  playerName: string;
  contact: string;
  date: string;
  hours: number[];
  amount: number;
  slipDataUrl: string | null;
  createdAt: number;
}

export function getPendingGroups(
  bookings: Record<string, Record<string, BookingSlot>>
): PendingBookingGroup[] {
  const map = new Map<string, PendingBookingGroup>();
  for (const [dateStr, dayMap] of Object.entries(bookings || {})) {
    for (const slot of Object.values(dayMap || {})) {
      if (slot.status !== "PENDING" || slot.source === "host") continue;
      const existing = map.get(slot.bookingId);
      if (existing) {
        existing.hours.push(slot.hour);
        if (!existing.slipDataUrl && slot.slipDataUrl) {
          existing.slipDataUrl = slot.slipDataUrl;
        }
      } else {
        map.set(slot.bookingId, {
          bookingId: slot.bookingId,
          playerName: slot.playerName,
          contact: slot.contact,
          date: dateStr,
          hours: [slot.hour],
          amount: slot.amount,
          slipDataUrl: slot.slipDataUrl,
          createdAt: slot.createdAt,
        });
      }
    }
  }
  return Array.from(map.values())
    .map((g) => ({ ...g, hours: g.hours.sort((a, b) => a - b) }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Merges live bookings fetched from the home host PC (/api/jkhub/state)
 * into our portal view so customers never double-book slots already reserved on the host.
 */
export function mergeHostBookingsIntoView(
  portalBookings: Record<string, Record<string, BookingSlot>>,
  hostBookingsRaw: Record<string, Record<string, Partial<BookingSlot>>> | null
): Record<string, Record<string, BookingSlot>> {
  if (!hostBookingsRaw || typeof hostBookingsRaw !== "object") {
    return portalBookings;
  }
  const merged: Record<string, Record<string, BookingSlot>> = {};
  for (const [dateStr, dayMap] of Object.entries(portalBookings || {})) {
    merged[dateStr] = { ...dayMap };
  }
  for (const [dateStr, dayMap] of Object.entries(hostBookingsRaw)) {
    if (!dayMap || typeof dayMap !== "object") continue;
    if (!merged[dateStr]) merged[dateStr] = {};
    for (const [hKey, rawSlot] of Object.entries(dayMap)) {
      if (!rawSlot || merged[dateStr][hKey]) continue;
      const hNum = Number(hKey);
      if (!Number.isInteger(hNum) || hNum < 0 || hNum > 23) continue;
      const rawStatus = String(rawSlot.status || "CONFIRMED").toUpperCase();
      const status: SlotStatus =
        rawStatus === "PENDING"
          ? "PENDING"
          : rawStatus === "PLAYING"
          ? "PLAYING"
          : "CONFIRMED";
      merged[dateStr][hKey] = {
        bookingId: String(rawSlot.bookingId || `host_${dateStr}_${hKey}`),
        ticketId: String(rawSlot.ticketId || "host"),
        playerName: String(rawSlot.playerName || "ลูกค้า (Host)"),
        contact: "",
        date: dateStr,
        hour: hNum,
        status,
        amount: Number(rawSlot.amount || 0),
        hoursCount: Number(rawSlot.hoursCount || 1),
        slipDataUrl: null,
        createdAt: Number(rawSlot.createdAt || Date.now()),
        source: "host",
      };
    }
  }
  return merged;
}

export interface TimetableRepository {
  readonly mode: "firestore" | "local";
  load(): Promise<TimetableState>;
  save(state: TimetableState): Promise<void>;
  subscribe(onChange: (state: TimetableState) => void): () => void;
}

class LocalTimetableRepository implements TimetableRepository {
  readonly mode = "local" as const;

  async load(): Promise<TimetableState> {
    if (typeof window === "undefined") return createDefaultTimetableState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultTimetableState();
      const parsed = JSON.parse(raw) as Partial<TimetableState>;
      return pruneOldBookings({
        settings: {
          ...DEFAULT_SHOP_SETTINGS,
          ...(parsed.settings || {}),
        },
        bookings: parsed.bookings || {},
        updatedAt: parsed.updatedAt || Date.now(),
      });
    } catch {
      return createDefaultTimetableState();
    }
  }

  async save(state: TimetableState): Promise<void> {
    if (typeof window === "undefined") return;
    const pruned = pruneOldBookings(state);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
    } catch {
      // If quota exceeded due to slip images, retry stripping old slip data
      const trimmed: TimetableState = {
        ...pruned,
        bookings: Object.fromEntries(
          Object.entries(pruned.bookings).map(([d, dm]) => [
            d,
            Object.fromEntries(
              Object.entries(dm).map(([h, slot]) => [
                h,
                { ...slot, slipDataUrl: null },
              ])
            ),
          ])
        ),
      };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // ignore
      }
    }
    try {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bc.postMessage(pruned);
      bc.close();
    } catch {
      // BroadcastChannel unsupported
    }
  }

  subscribe(onChange: (state: TimetableState) => void): () => void {
    if (typeof window === "undefined") return () => {};
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (ev: MessageEvent<TimetableState>) => {
        if (ev.data && typeof ev.data === "object") {
          onChange(pruneOldBookings(ev.data));
        }
      };
    } catch {
      bc = null;
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY && ev.newValue) {
        try {
          onChange(pruneOldBookings(JSON.parse(ev.newValue) as TimetableState));
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      if (bc) bc.close();
    };
  }
}

class FirestoreTimetableRepository implements TimetableRepository {
  readonly mode = "firestore" as const;
  private readonly fallback = new LocalTimetableRepository();

  async load(): Promise<TimetableState> {
    const db = getFirestoreDb();
    if (!db) return this.fallback.load();
    try {
      const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        const local = await this.fallback.load();
        return local;
      }
      const data = snap.data() as Partial<TimetableState>;
      const merged = pruneOldBookings({
        settings: {
          ...DEFAULT_SHOP_SETTINGS,
          ...(data.settings || {}),
        },
        bookings: data.bookings || {},
        updatedAt: data.updatedAt || Date.now(),
      });
      await this.fallback.save(merged);
      return merged;
    } catch (err) {
      console.warn("[JKHub] Firestore timetable load failed, using fallback:", err);
      return this.fallback.load();
    }
  }

  async save(state: TimetableState): Promise<void> {
    const pruned = pruneOldBookings(state);
    await this.fallback.save(pruned);
    const db = getFirestoreDb();
    if (!db) return;
    try {
      const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
      await setDoc(ref, pruned, { merge: false });
    } catch (err) {
      console.warn("[JKHub] Firestore timetable save failed:", err);
    }
  }

  subscribe(onChange: (state: TimetableState) => void): () => void {
    const db = getFirestoreDb();
    if (!db) return this.fallback.subscribe(onChange);
    try {
      const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
      return onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as Partial<TimetableState>;
          const merged = pruneOldBookings({
            settings: {
              ...DEFAULT_SHOP_SETTINGS,
              ...(data.settings || {}),
            },
            bookings: data.bookings || {},
            updatedAt: data.updatedAt || Date.now(),
          });
          void this.fallback.save(merged);
          onChange(merged);
        },
        (err) => {
          console.warn("[JKHub] Firestore snapshot error:", err);
        }
      );
    } catch {
      return this.fallback.subscribe(onChange);
    }
  }
}

export function createTimetableRepository(): TimetableRepository {
  if (isFirebaseConfigured) {
    return new FirestoreTimetableRepository();
  }
  return new LocalTimetableRepository();
}
