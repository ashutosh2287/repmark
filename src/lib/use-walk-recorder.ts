"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appendFix, walkDevice, footSport, type Sport, type Draft, type RoutePoint } from "./walk";
import { localDate } from "./workout-log";

export function useWalkRecorder(user: string) {
  const device = walkDevice,
    key = "repmark-activity-draft:" + user;
  const current = useRef<Draft | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(true);
  const [now, setNow] = useState(Date.now);
  const cleanup = useRef<() => void>(() => {});
  const cursor = useRef({ id: "", offset: 0, leg: -1, route: [] as RoutePoint[], metres: 0 });
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  const mounted = useRef(true);
  const locked = useRef(false);
  const update = useCallback((next: Draft | null) => {
    current.current = next;
    if (mounted.current) {
      setDraft(next);
      setNow(Date.now());
    }
  }, []);
  const persist = useCallback(
    (next: Draft | null) => {
      try {
        if (next)
          localStorage.setItem(
            key,
            JSON.stringify({
              ...next,
              startedAt: null,
              elapsed: next.elapsed + (next.startedAt ? Math.max(0, Date.now() - next.startedAt) : 0),
            }),
          );
        else localStorage.removeItem(key);
      } catch {
        if (mounted.current)
          setStatus("Device storage is full. Keep this page open until you save the walk.");
      }
    },
    [key],
  );
  const pauseBrowser = useCallback(() => {
    cleanup.current();
    cleanup.current = () => {};
    const next = current.current;
    if (next?.startedAt) {
      const paused = {
        ...next,
        elapsed: next.elapsed + Math.max(0, Date.now() - next.startedAt),
        startedAt: null,
      };
      update(paused);
      persist(paused);
    }
  }, [persist, update]);

  const refresh = useCallback(() => {
    const read = async () => {
      if (!device || !mounted.current) return;
      let more: boolean;
      do {
        const prev = cursor.current;
        const { walk } = await device.state({ user, id: prev.id, offset: prev.offset });
        if (!mounted.current) return;
        if (!walk) {
          if (current.current?.native) update(null);
          cursor.current = { id: "", offset: 0, leg: -1, route: [], metres: 0 };
          return;
        }
        if (walk.id !== prev.id) cursor.current = { id: walk.id, offset: 0, leg: -1, route: [], metres: 0 };
        const data = cursor.current;
        for (const fix of walk.fixes) {
          const segment = (data.route.at(-1)?.segment ?? 0) + (fix.leg !== data.leg ? 1 : 0);
          const result = appendFix(data.route, fix, segment, walk.sport);
          data.route = result.route;
          data.metres += result.metres;
          data.leg = fix.leg;
        }
        data.offset = walk.offset;
        more = walk.fixes.length === 512;
        update({
          id: walk.id,
          mode: walk.mode,
          sport: walk.sport ?? "Walk",
          date: walk.date,
          timeZone: walk.timeZone,
          native: true,
          began: walk.began,
          ended: walk.ended,
          elapsed: walk.activeMs,
          startedAt: walk.status === "running" ? Date.now() : null,
          steps: footSport(walk.sport) ? walk.steps : null,
          sensor: walk.priorSteps ? "motion" : walk.sensor,
          route: data.route,
          metres:
            data.route.length || walk.priorMetres != null ? data.metres + (walk.priorMetres ?? 0) : null,
        });
        setStatus(walk.message);
      } while (more);
    };
    const task = serial.current.then(read, read);
    serial.current = task.catch(() => {});
    return task;
  }, [device, user, update]);

  useEffect(() => {
    mounted.current = true;
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (saved) update({ ...saved, startedAt: null });
    } catch {}
    const read = () =>
      refresh().catch(() => {
        if (mounted.current) setStatus("Could not read the Android recorder. Reopen Activity to retry.");
      });
    void read().finally(() => {
      if (mounted.current) setBusy(false);
    });
    const hide = () => {
      if (!current.current?.native && current.current?.startedAt) {
        pauseBrowser();
        setStatus("Walk paused. Keep the page visible while recording.");
      }
    };
    const visibility = () => {
      if (document.hidden) hide();
      else void read();
    };
    const tick = window.setInterval(() => {
      if (document.hidden) return;
      if (current.current?.startedAt) setNow(Date.now());
      if (device && !locked.current && current.current?.native && !current.current.ended) void read();
      if (current.current?.startedAt && !current.current.native) persist(current.current);
    }, 2000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    return () => {
      mounted.current = false;
      clearInterval(tick);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      if (!current.current?.native) pauseBrowser();
    };
  }, [device, key, pauseBrowser, persist, refresh, update]);

  async function act<T>(work: () => Promise<T>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      return await work();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not update this walk. Try again.");
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function start(mode: Draft["mode"], sport: Sport = "Walk") {
    return act(async () => {
      const previous = current.current;
      if (previous?.startedAt || previous?.ended) return;
      const value: Draft = previous ?? {
        id: crypto.randomUUID(),
        date: localDate(),
        mode,
        sport,
        steps: null,
        metres: null,
        elapsed: 0,
        startedAt: null,
        began: Date.now(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      };
      if (device) {
        const legacy = previous && !previous.native;
        await device.start({
          user,
          id: value.id,
          date: value.date,
          mode: value.mode,
          sport: value.sport,
          timeZone: value.timeZone,
          priorActiveMs: legacy ? previous.elapsed : undefined,
          priorSteps: legacy ? (previous.steps ?? undefined) : undefined,
          priorMetres: legacy ? (previous.metres ?? undefined) : undefined,
        });
        // Only retire the old browser draft after Android has journaled the same walk.
        if (legacy) persist(null);
        await refresh();
        return;
      }
      const running = { ...value, startedAt: Date.now(), segment: (value.route?.at(-1)?.segment ?? 0) + 1 };
      update(running);
      persist(running);
      let watch: number | undefined;
      let removeMotion = () => {};
      cleanup.current = () => {
        if (watch !== undefined) navigator.geolocation.clearWatch(watch);
        removeMotion();
      };
      setStatus("Recording while this page is visible.");
      const sensor =
        typeof DeviceMotionEvent !== "undefined"
          ? (DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> })
          : null;
      let motionAllowed = false;
      try {
        motionAllowed =
          footSport(value.sport) && !!sensor && (!sensor.requestPermission || (await sensor.requestPermission()) === "granted");
      } catch {}
      if (current.current?.startedAt !== running.startedAt || !mounted.current) return;
      if (motionAllowed) {
        let baseline: number | null = null,
          peak = 0,
          above = false;
        const motion = (e: DeviceMotionEvent) => {
          const a = e.accelerationIncludingGravity,
            d = current.current;
          if (!d?.startedAt || !a || a.x === null || a.y === null || a.z === null) return;
          const magnitude = Math.hypot(a.x, a.y, a.z);
          if (!Number.isFinite(magnitude)) return;
          baseline = baseline === null ? magnitude : baseline * 0.9 + magnitude * 0.1;
          const diff = magnitude - baseline;
          if (diff > 1.25 && !above && Date.now() - peak > 300) {
            peak = Date.now();
            above = true;
            update({ ...d, sensor: "motion", steps: (d.steps ?? 0) + 1 });
          } else if (d.steps === null) update({ ...d, sensor: "motion", steps: 0 });
          if (diff < 0.25) above = false;
        };
        window.addEventListener("devicemotion", motion);
        removeMotion = () => window.removeEventListener("devicemotion", motion);
      }
      if (value.mode === "outdoor" && navigator.geolocation) {
        watch = navigator.geolocation.watchPosition(
          (p) => {
            const d = current.current;
            if (!d?.startedAt || d.startedAt !== running.startedAt) return;
            const fix = {
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
              accuracy: p.coords.accuracy,
              timestamp: p.timestamp,
            };
            if (fix.timestamp < running.startedAt) return;
            const before = d.route ?? [];
            const result = appendFix(before, fix, d.segment ?? 1, d.sport);
            if (result.route !== before) {
              update({
                ...d,
                route: result.route,
                segment: result.route.at(-1)!.segment,
                metres: (d.metres ?? 0) + result.metres,
              });
              setStatus("GPS connected · recording while this page is visible.");
            } else if (fix.accuracy > 35) setStatus("Waiting for a clearer GPS signal.");
          },
          () => setStatus("GPS unavailable. You can enter distance when you finish."),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
        );
      }
    });
  }
  async function pause() {
    return act(async () => {
      const d = current.current;
      if (d?.native && device) {
        await device.command({ user, id: d.id, action: "pause" });
        await refresh();
      } else pauseBrowser();
    });
  }
  async function finish() {
    return act(async () => {
      const d = current.current;
      if (!d) return;
      if (d.native && device) {
        if (!d.ended) await device.command({ user, id: d.id, action: "finish" });
        await refresh();
      } else {
        pauseBrowser();
        const done = { ...current.current!, ended: d.ended ?? Date.now() };
        update(done);
        persist(done);
      }
      return current.current;
    });
  }
  async function clear() {
    return act(async () => {
      const d = current.current;
      if (d?.native && device) await device.command({ user, id: d.id, action: "clear" });
      cleanup.current();
      update(null);
      persist(null);
      setStatus("");
    });
  }
  return {
    draft,
    busy,
    status,
    start,
    pause,
    finish,
    clear,
    native: !!device,
    elapsed: (draft?.elapsed ?? 0) + (draft?.startedAt ? Math.max(0, now - draft.startedAt) : 0),
  };
}
