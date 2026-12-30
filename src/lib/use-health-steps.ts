"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DailyHealthSteps } from "./activity";

export type HealthStepStatus = { available: boolean; granted: boolean; phoneCounting: boolean };
type HealthStepsDevice = {
  status(): Promise<HealthStepStatus>;
  connect(): Promise<HealthStepStatus>;
  readRecentSteps(): Promise<{ steps: DailyHealthSteps }>;
  openSettings(): Promise<void>;
};

let device: HealthStepsDevice | undefined;

export function configureHealthSteps(adapter: HealthStepsDevice) {
  device = adapter;
}

export function useHealthSteps(userId: string) {
  const key = "repmark-health-steps:" + userId;
  const [status, setStatus] = useState<HealthStepStatus>();
  const [steps, setSteps] = useState<DailyHealthSteps>({});
  const [enabled, setEnabled] = useState(false);
  const [lastRead,setLastRead]=useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const connecting = useRef(false);
  const reader = device;
  const invalidate = useCallback(() => { ++request.current; }, []);

  const refresh = useCallback(async () => {
    if (!reader || connecting.current) return;
    const id = ++request.current;
    try {
      const optedIn = localStorage.getItem(key) === "1";
      const next = await reader.status();
      if (id !== request.current) return;
      setEnabled(optedIn);
      setStatus(next);
      if (!optedIn || !next.granted) {
        setSteps({});
        setError("");
        return;
      }
      const result = await reader.readRecentSteps();
      if (id === request.current) {
        setSteps(result.steps);
        setLastRead(Date.now());
        setError("");
      }
    } catch {
      if (id === request.current) {
        setSteps({});
        setError("Health Connect steps are unavailable. Check step access and try again.");
      }
    }
  }, [key, reader]);

  useEffect(() => {
    if (!reader) return;
    const onVisible = () => { if (!document.hidden) void refresh(); };
    void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      invalidate();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reader, refresh, invalidate]);

  async function connect() {
    if (!reader || connecting.current) return;
    const id = ++request.current;
    connecting.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await reader.connect();
      if (id !== request.current) return;
      setStatus(next);
      if (!next.granted) {
        setSteps({});
        setError("Step access is off. You can enable it in Health Connect settings.");
        return;
      }
      localStorage.setItem(key, "1");
      connecting.current = false;
      await refresh();
    } catch {
      if (id === request.current) setError("Could not connect to Health Connect.");
    } finally {
      connecting.current = false;
      setBusy(false);
    }
  }

  function disconnect() {
    try {
      localStorage.removeItem(key);
      ++request.current;
      setEnabled(false);
      setSteps({});
      setError("");
    } catch {
      setError("Could not change Health Connect settings on this device.");
    }
  }

  async function openSettings() {
    try { await reader?.openSettings(); }
    catch { setError("Open Health Connect from Android Settings to manage step access."); }
  }

  return { native: Boolean(reader), lastRead, status, enabled, steps, busy, error, refresh, connect, disconnect, openSettings };
}
