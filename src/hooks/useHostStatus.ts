"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type HostStatus = "checking" | "online" | "standby";

export interface UseHostStatusResult {
  status: HostStatus;
  latencyMs: number | null;
  lastChecked: Date | null;
  isWaking: boolean;
  wakeSecondsElapsed: number;
  wakeProgress: number;
  triggerWakeState: () => void;
  recheckNow: () => Promise<void>;
}

const POLL_INTERVAL_MS = 5000;
const REQUEST_TIMEOUT_MS = 4000;
const WAKE_ESTIMATED_SECONDS = 45;

export function useHostStatus(streamUrl: string): UseHostStatusResult {
  const [status, setStatus] = useState<HostStatus>("checking");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [isWaking, setIsWaking] = useState(false);
  const [wakeSecondsElapsed, setWakeSecondsElapsed] = useState(0);

  const isCheckingRef = useRef(false);

  const checkHost = useCallback(async () => {
    if (isCheckingRef.current) return;
    isCheckingRef.current = true;

    const start = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const target = `${streamUrl.replace(/\/+$/, "")}/?_hc=${Date.now()}`;
      const res = await fetch(target, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        signal: controller.signal,
      });

      const elapsed = Math.round(performance.now() - start);
      if (res.ok || res.status < 500) {
        setStatus("online");
        setLatencyMs(elapsed);
        setIsWaking(false);
        setWakeSecondsElapsed(0);
      } else {
        setStatus("standby");
        setLatencyMs(null);
      }
    } catch {
      setStatus("standby");
      setLatencyMs(null);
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
    triggerWakeState,
    recheckNow: checkHost,
  };
}
