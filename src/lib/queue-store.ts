export type QueueStatus = "playing" | "waiting";

export interface QueueEntry {
  id: string;
  playerName: string;
  bookingCode: string;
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

/**
 * Interface สำหรับเชื่อมต่อระบบคิว (ออกแบบให้สลับเป็น Firebase Firestore ได้ทันที)
 * หากต้องการใช้ Firebase Firestore ให้สร้างคลาส FirestoreQueueStore ที่ implement interface นี้
 */
export interface QueueRepository {
  load(): QueueState;
  save(state: QueueState): void;
  subscribe(listener: (state: QueueState) => void): () => void;
}

const STORAGE_KEY = "jkhub_queue_state_v1";
const MY_TICKET_KEY = "jkhub_my_ticket_id_v1";
const CHANNEL_NAME = "jkhub_queue_sync";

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

export class LocalQueueRepository implements QueueRepository {
  load(): QueueState {
    if (typeof window === "undefined") {
      return { entries: [], updatedAt: Date.now() };
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { entries: [], updatedAt: Date.now() };
      }
      const parsed = JSON.parse(raw) as QueueState;
      if (!Array.isArray(parsed.entries)) {
        return { entries: [], updatedAt: Date.now() };
      }
      return parsed;
    } catch {
      return { entries: [], updatedAt: Date.now() };
    }
  }

  save(state: QueueState): void {
    if (typeof window === "undefined") return;
    const nextState: QueueState = {
      ...state,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));

    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(nextState);
      ch.close();
    } catch {
      // BroadcastChannel may not be supported in older browsers
    }
  }

  subscribe(listener: (state: QueueState) => void): () => void {
    if (typeof window === "undefined") return () => {};

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        listener(this.load());
      }
    };
    window.addEventListener("storage", onStorage);

    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (event) => {
        if (event.data && Array.isArray(event.data.entries)) {
          listener(event.data as QueueState);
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

export const queueRepo: QueueRepository = new LocalQueueRepository();

export function getMyTicketId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(MY_TICKET_KEY);
}

export function setMyTicketId(id: string | null): void {
  if (typeof window === "undefined") return;
  if (id) {
    window.localStorage.setItem(MY_TICKET_KEY, id);
  } else {
    window.localStorage.removeItem(MY_TICKET_KEY);
  }
}

export function normalizeQueueState(state: QueueState, now = Date.now()): {
  state: QueueState;
  changed: boolean;
} {
  let changed = false;
  let entries = [...state.entries];

  // Remove expired active session
  const activeIdx = entries.findIndex((e) => e.status === "playing");
  if (activeIdx !== -1) {
    const active = entries[activeIdx];
    if (active.endsAt && active.endsAt <= now) {
      entries.splice(activeIdx, 1);
      changed = true;
    }
  }

  // Promote first waiting player if nobody is playing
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
  bookingCodeInput: string,
  durationMinutes: number
): { nextState: QueueState; created: QueueEntry } {
  const now = Date.now();
  const normalized = normalizeQueueState(state, now).state;
  const hasPlaying = normalized.entries.some((e) => e.status === "playing");

  const cleanCode = bookingCodeInput.trim().toUpperCase() || generateBookingCode();
  const entry: QueueEntry = {
    id: generateId(),
    playerName: playerName.trim(),
    bookingCode: cleanCode,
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
