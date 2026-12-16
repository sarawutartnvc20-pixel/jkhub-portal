import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
} from "firebase/firestore";
import { getFirestoreDb, isFirebaseConfigured } from "@/lib/firebase";

export type QueueStatus = "playing" | "waiting";
export type QueueBackendMode = "firebase" | "local";

export interface QueueEntry {
  id: string;
  playerName: string;
  contact: string;
  bookingCode: string;
  packageLabel: string;
  durationMinutes: number;
  joinedAt: number;
  startedAt: number | null;
  endsAt: number | null;
  status: QueueStatus;
}

export interface QueueState {
  entries: QueueEntry[];
  updatedAt: number;
}

export interface QueueRepository {
  readonly mode: QueueBackendMode;
  load(): Promise<QueueState>;
  save(state: QueueState): Promise<void>;
  subscribe(listener: (state: QueueState) => void): () => void;
}

const STORAGE_KEY = "jkhub_queue_state_v2";
const MY_TICKET_KEY = "jkhub_my_ticket_id_v1";
const CHANNEL_NAME = "jkhub_queue_sync_v2";
const FIRESTORE_COLLECTION = "jkhub_lobby";
const FIRESTORE_DOC_ID = "main_queue";

export const TIME_PACKAGES = [
  { minutes: 60, label: "1 ชม.", subtitle: "60 นาที · ยอดนิยม", badge: "แนะนำ" },
  { minutes: 120, label: "2 ชม.", subtitle: "120 นาที · เล่นกำลังดี", badge: "คุ้มค่า" },
  { minutes: 180, label: "3 ชม.", subtitle: "180 นาที · เล่นยาวต่อเนื่อง", badge: "มาราธอน" },
] as const;

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `jk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generateBookingCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `JK-${num}`;
}

function sanitizeEntries(raw: unknown): QueueEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: typeof item.id === "string" && item.id ? item.id : generateId(),
      playerName: typeof item.playerName === "string" ? item.playerName : "ผู้เล่น",
      contact: typeof item.contact === "string" ? item.contact : "",
      bookingCode:
        typeof item.bookingCode === "string" && item.bookingCode
          ? item.bookingCode
          : generateBookingCode(),
      packageLabel:
        typeof item.packageLabel === "string" && item.packageLabel
          ? item.packageLabel
          : `${Math.max(1, Math.round(Number(item.durationMinutes || 60) / 60))} ชม.`,
      durationMinutes: Number(item.durationMinutes) > 0 ? Number(item.durationMinutes) : 60,
      joinedAt: typeof item.joinedAt === "number" ? item.joinedAt : Date.now(),
      startedAt: typeof item.startedAt === "number" ? item.startedAt : null,
      endsAt: typeof item.endsAt === "number" ? item.endsAt : null,
      status: item.status === "playing" ? "playing" : "waiting",
    }));
}

export class LocalQueueRepository implements QueueRepository {
  readonly mode: QueueBackendMode = "local";

  loadSync(): QueueState {
    if (typeof window === "undefined") {
      return { entries: [], updatedAt: Date.now() };
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { entries: [], updatedAt: Date.now() };
      const parsed = JSON.parse(raw) as Partial<QueueState>;
      return {
        entries: sanitizeEntries(parsed.entries),
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
      };
    } catch {
      return { entries: [], updatedAt: Date.now() };
    }
  }

  async load(): Promise<QueueState> {
    return this.loadSync();
  }

  async save(state: QueueState): Promise<void> {
    if (typeof window === "undefined") return;
    const nextState: QueueState = {
      entries: state.entries,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));

    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(nextState);
      ch.close();
    } catch {
      // Ignore if BroadcastChannel is unsupported
    }
  }

  subscribe(listener: (state: QueueState) => void): () => void {
    if (typeof window === "undefined") return () => {};

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        listener(this.loadSync());
      }
    };
    window.addEventListener("storage", onStorage);

    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (event) => {
        if (event.data && Array.isArray(event.data.entries)) {
          listener({
            entries: sanitizeEntries(event.data.entries),
            updatedAt:
              typeof event.data.updatedAt === "number"
                ? event.data.updatedAt
                : Date.now(),
          });
        }
      };
    } catch {
      // Ignore if BroadcastChannel is unavailable
    }

    return () => {
      window.removeEventListener("storage", onStorage);
      ch?.close();
    };
  }
}

export class FirestoreQueueRepository implements QueueRepository {
  readonly mode: QueueBackendMode = "firebase";
  private readonly fallback = new LocalQueueRepository();

  async load(): Promise<QueueState> {
    const db = getFirestoreDb();
    if (!db) return this.fallback.load();
    try {
      const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return { entries: [], updatedAt: Date.now() };
      }
      const data = snap.data();
      return {
        entries: sanitizeEntries(data.entries),
        updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : Date.now(),
      };
    } catch (err) {
      console.warn("[JKHub Firestore] load failed, falling back to LocalStorage:", err);
      return this.fallback.load();
    }
  }

  async save(state: QueueState): Promise<void> {
    const nextState: QueueState = {
      entries: state.entries,
      updatedAt: Date.now(),
    };
    const db = getFirestoreDb();
    if (!db) {
      await this.fallback.save(nextState);
      return;
    }
    try {
      const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
      await setDoc(ref, nextState, { merge: true });
    } catch (err) {
      console.warn("[JKHub Firestore] save failed, falling back to LocalStorage:", err);
      await this.fallback.save(nextState);
    }
  }

  subscribe(listener: (state: QueueState) => void): () => void {
    const db = getFirestoreDb();
    if (!db) return this.fallback.subscribe(listener);
    const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          listener({ entries: [], updatedAt: Date.now() });
          return;
        }
        const data = snap.data();
        listener({
          entries: sanitizeEntries(data.entries),
          updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : Date.now(),
        });
      },
      (err) => {
        console.warn("[JKHub Firestore] realtime listener error:", err);
      }
    );
    return unsub;
  }
}

export function createQueueRepository(): QueueRepository {
  return isFirebaseConfigured
    ? new FirestoreQueueRepository()
    : new LocalQueueRepository();
}

export function getMyTicketId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(MY_TICKET_KEY);
  } catch {
    return null;
  }
}

export function setMyTicketId(id: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id) window.localStorage.setItem(MY_TICKET_KEY, id);
    else window.localStorage.removeItem(MY_TICKET_KEY);
  } catch {
    // Ignore private-mode storage errors
  }
}

export function normalizeQueueState(
  state: QueueState,
  now = Date.now()
): { state: QueueState; changed: boolean } {
  let changed = false;
  const entries = [...state.entries];

  // Remove expired active session
  const activeIdx = entries.findIndex((e) => e.status === "playing");
  if (activeIdx !== -1) {
    const active = entries[activeIdx];
    if (active.endsAt && active.endsAt <= now) {
      entries.splice(activeIdx, 1);
      changed = true;
    }
  }

  // Promote first waiting player if nobody is currently playing
  const hasPlaying = entries.some((e) => e.status === "playing");
  if (!hasPlaying && entries.length > 0) {
    const first = entries[0];
    entries[0] = {
      ...first,
      status: "playing",
      startedAt: now,
      endsAt: now + first.durationMinutes * 60 * 1000,
    };
    changed = true;
  }

  return {
    state: { entries, updatedAt: now },
    changed,
  };
}

export function addQueueEntry(
  state: QueueState,
  playerName: string,
  contact: string,
  durationMinutes: number,
  packageLabel?: string
): { nextState: QueueState; created: QueueEntry } {
  const now = Date.now();
  const normalized = normalizeQueueState(state, now).state;
  const hasPlaying = normalized.entries.some((e) => e.status === "playing");

  const pkgLabel =
    packageLabel ||
    `${Math.max(1, Math.round(durationMinutes / 60))} ชม.`;

  const entry: QueueEntry = {
    id: generateId(),
    playerName: playerName.trim(),
    contact: contact.trim(),
    bookingCode: generateBookingCode(),
    packageLabel: pkgLabel,
    durationMinutes,
    joinedAt: now,
    startedAt: hasPlaying ? null : now,
    endsAt: hasPlaying ? null : now + durationMinutes * 60 * 1000,
    status: hasPlaying ? "waiting" : "playing",
  };

  return {
    nextState: {
      entries: [...normalized.entries, entry],
      updatedAt: now,
    },
    created: entry,
  };
}

export function removeQueueEntry(state: QueueState, id: string): QueueState {
  const now = Date.now();
  const filtered = state.entries.filter((e) => e.id !== id);
  return normalizeQueueState({ entries: filtered, updatedAt: now }, now).state;
}

export function advanceQueue(state: QueueState): QueueState {
  const now = Date.now();
  const remaining = state.entries.filter((e) => e.status !== "playing");
  return normalizeQueueState({ entries: remaining, updatedAt: now }, now).state;
}

export function maskContact(contact: string): string {
  const clean = contact.trim();
  if (!clean) return "—";
  if (clean.length <= 4) return clean;
  if (/^\d{9,10}$/.test(clean.replace(/[-\s]/g, ""))) {
    const digits = clean.replace(/[-\s]/g, "");
    return `${digits.slice(0, 3)}-xxx-${digits.slice(-3)}`;
  }
  return `${clean.slice(0, 3)}***${clean.slice(-2)}`;
}
