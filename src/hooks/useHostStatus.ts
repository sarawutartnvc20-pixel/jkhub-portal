"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BookingSlot, ShopSettings } from "@/lib/timetable-store";

export type HostStatus = "checking" | "online" | "standby";

export interface UseHostStatusResult {
  status: HostStatus;
  latencyMs: number | null;
  lastChecked: Date | null;
  isWaking: boolean;
  wakeSecondsElapsed: number;
  wakeProgress: number;
  hostBookings: Record<string, Record<string, Partial<BookingSlot>>> | null;
  hostSettings: Partial<ShopSettings> | null;
  triggerWakeState: () => void;
  recheckNow: () => Promise<void>;
}

const POLL_INTERVAL_MS = 5000;
const REQUEST_TIMEOUT_MS = 3800;
const WAKE_ESTIMATED_SECONDS = 45;

interface HostStatePayload {
  bookings?: Record<string, Record<string, Partial<BookingSlot>>>;
  settings?: Partial<ShopSettings>;
}

export function useHostStatus(streamUrl: string): UseHostStatusResult {
  const [status, setStatus] = useState<HostStatus>("checking");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [isWaking, setIsWaking] = useState(false);
  const [wakeSecondsElapsed, setWakeSecondsElapsed] = useState(0);
  const [hostBookings, setHostBookings] = useState<Record<
    string,
    Record<string, Partial<BookingSlot>>
  > | null>(null);
  const [hostSettings, setHostSettings] = useState<Partial<ShopSettings> | null>(
    null
  );

  const isCheckingRef = useRef(false);

  const checkHost = useCallback(async () => {
    if (isCheckingRef.current) return;
    isCheckingRef.current = true;

    const base = streamUrl.replace(/\/+$/, "");
    const start = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(`${base}/api/jkhub/state?_hc=${Date.now()}`, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        signal: controller.signal,
      });

      const elapsed = Math.round(performance.now() - start);
      if (res.ok) {
        setStatus("online");
        setLatencyMs(elapsed);
        setIsWaking(false);
        setWakeSecondsElapsed(0);
        try {
          const data = (await res.json()) as HostStatePayload;
          if (data && data.bookings && typeof data.bookings === "object") {
            setHostBookings(data.bookings);
          }
          if (data && data.settings && typeof data.settings === "object") {
            setHostSettings(data.settings);
          }
        } catch {
          // Ignore non-JSON body
        }
      } else if (res.status >= 200 && res.status < 500) {
        setStatus("online");
        setLatencyMs(elapsed);
        setIsWaking(false);
        setWakeSecondsElapsed(0);
      } else {
        setStatus("standby");
        setLatencyMs(null);
      }
    } catch {
      try {
        const ctrl2 = new AbortController();
        const tid2 = setTimeout(() => ctrl2.abort(), 2200);
        await fetch(`${base}/?_hc=${Date.now()}`, {
          method: "GET",
          mode: "no-cors",
          cache: "no-store",
          signal: ctrl2.signal,
        });
        clearTimeout(tid2);
        const elapsed = Math.round(performance.now() - start);
        setStatus("online");
        setLatencyMs(elapsed);
        setIsWaking(false);
        setWakeSecondsElapsed(0);
      } catch {
        setStatus("standby");
        setLatencyMs(null);
      }
    } finally {
      clearTimeout(timeoutId);
      setLastChecked(new Date());
      isCheckingRef.current = false;
    }
  }, [streamUrl]);

  useEffect(() => {
    void checkHost();
    const timer = setInterval(() => {
      void checkHost();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [checkHost]);

  useEffect(() => {
    if (!isWaking) return;
    const interval = setInterval(() => {
      setWakeSecondsElapsed((prev) => {
        if (prev >= 90) {
          setIsWaking(false);
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isWaking]);

  const triggerWakeState = useCallback(() => {
    setIsWaking(true);
    setWakeSecondsElapsed(0);
  }, []);

  const wakeProgress = Math.min(
    96,
    Math.round((wakeSecondsElapsed / WAKE_ESTIMATED_SECONDS) * 100)
  );

  return {
    status,
    latencyMs,
    lastChecked,
    isWaking,
    wakeSecondsElapsed,
    wakeProgress,
    hostBookings,
    hostSettings,
    triggerWakeState,
    recheckNow: checkHost,
  };
}
