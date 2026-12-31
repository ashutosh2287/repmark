"use client";

import { useEffect } from "react";
import { pauseAfterAbsence, type WorkoutPresence } from "@/lib/workout-timing";
import { updateWorkoutStorage, workoutStorage, type WorkoutLogState } from "@/lib/workout-storage";

export const workoutStorageChanged = "repmark-workout-changed";

export function useWorkoutPresence(userId?: string) {
  useEffect(() => {
    if (!userId) return;
    const key = "repmark-workout-presence:" + userId;
    let stopped = false;
    let known: WorkoutPresence | undefined;
    let departedAt: number | undefined;
    let work = Promise.resolve();
    function read(): WorkoutPresence | undefined {
      try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined; }
      catch { return undefined; }
    }
    function checkpoint(presence: WorkoutPresence) {
      try {
        const previous = read();
        if (previous?.id === presence.id && previous.runningSince === presence.runningSince && previous.at > presence.at) return;
        localStorage.setItem(key, JSON.stringify(presence));
      } catch { /* The timer remains usable if browser storage is disabled. */ }
    }
    function refresh() {
      if (document.hidden || departedAt !== undefined) return;
      work = work.then(async () => {
        if (stopped || document.hidden || departedAt !== undefined) return;
        const state = await workoutStorage<WorkoutLogState | undefined>(userId!, "get");
        if (stopped || document.hidden || departedAt !== undefined) return;
        const draft = state?.draft;
        const runningSince = draft?.timer?.runningSince;
        if (!draft || runningSince == null) { known = undefined; return; }
        const now = Date.now();
        const presence = read();
        if (pauseAfterAbsence(draft, presence, now) !== draft) {
          await updateWorkoutStorage(userId!, latest => {
            if (!latest.draft || latest.generation !== state.generation) return latest;
            const next = pauseAfterAbsence(latest.draft, read(), now);
            return next === latest.draft ? latest : {...latest, draft: next};
          });
          known = undefined;
          window.dispatchEvent(new Event(workoutStorageChanged));
          if (typeof BroadcastChannel !== "undefined") {
            const channel = new BroadcastChannel("repmark-workout:" + userId);
            channel.postMessage("changed");
            channel.close();
          }
          return;
        }
        known = { id: draft.workout.id, runningSince, at: now };
        checkpoint(known);
      }).catch(() => undefined);
    }
    function leave() {
      if (departedAt !== undefined) return;
      departedAt = Date.now();
      if (known) checkpoint({ ...known, at: departedAt });
    }
    function returnToApp() { departedAt = undefined; refresh(); }
    function visibility() { if (document.hidden) leave(); else returnToApp(); }

    refresh();
    const heartbeat = window.setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", returnToApp);
    window.addEventListener("repmark-native-background", leave);
    window.addEventListener("repmark-native-foreground", returnToApp);
    window.addEventListener(workoutStorageChanged, refresh);
    return () => {
      stopped = true;
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", returnToApp);
      window.removeEventListener("repmark-native-background", leave);
      window.removeEventListener("repmark-native-foreground", returnToApp);
      window.removeEventListener(workoutStorageChanged, refresh);
    };
  }, [userId]);
}
