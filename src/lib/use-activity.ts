"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { defaultActivityGoals, type ActivityGoals, type ActivityRecord } from "./activity";
import { localRouteKey } from "./walk";

type Pending = { record: ActivityRecord; delete?: true };
type State = {
  records: ActivityRecord[];
  pending: Record<string, Pending>;
  goals: ActivityGoals;
  goalPending?: boolean;
  deferred?: Record<string, ActivityRecord>;
};
const empty: State = { records: [], pending: {}, goals: defaultActivityGoals };
const active = new Map<string, Promise<void>>();

// JSONB may return object keys in a different order on a retried write.
function sameField(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const left = Object.entries(a).filter(([, v]) => v !== undefined),
    right = Object.entries(b).filter(([, v]) => v !== undefined);
  return (
    left.length === right.length &&
    left.every(([k, v]) => Object.hasOwn(b, k) && sameField(v, (b as Record<string, unknown>)[k]))
  );
}

export function useActivity(userId: string) {
  const key = `repmark-activity:${userId}`;
  const [state, setState] = useState<State>(empty);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const read = useCallback(() => {
    try {
      return (JSON.parse(localStorage.getItem(key) ?? "null") as State) ?? empty;
    } catch {
      return empty;
    }
  }, [key]);
  const write = useCallback(
    (next: State) => {
      localStorage.setItem(key, JSON.stringify(next));
      setState(next);
      window.dispatchEvent(new CustomEvent("repmark-activity-change", { detail: key }));
    },
    [key],
  );
  const sync = useCallback(async () => {
    if (!userId || !navigator.onLine || active.has(key)) return;
    const run = async () => {
      if (localStorage.getItem(key) === null) write(read());
      // Each PostgREST builder retains filters, including limit and version.
      const table = () => supabase.from("walking_activity");
      const initial = read();
      const queued = {
        ...Object.fromEntries(
          Object.entries(initial.deferred ?? {}).map(([id, record]) => [id, { record } as Pending]),
        ),
        ...initial.pending,
      };
      let hasDetails = true;
      if (Object.values(queued).some((change) => change.record.walk_details)) {
        const probe = await table().select("walk_details").limit(0);
        if (probe.error) {
          if (!["42703", "PGRST204"].includes(probe.error.code)) throw probe.error;
          hasDetails = false;
        }
      }
      for (const [id, change] of Object.entries(queued)) {
        if (!hasDetails && !initial.pending[id]) continue;
        const { data: remote, error: lookupError } = await table()
          .select("version")
          .eq("user_id", userId)
          .eq("id", id)
          .maybeSingle();
        if (lookupError) throw lookupError;
        const record = { ...change.record };
        if (!hasDetails) delete record.walk_details;
        if (remote && remote.version !== record.version && remote.version !== record.version + 1)
          throw Error("A walking record changed on another device. Review before retrying.");
        if (change.delete) {
          if (remote) {
            if (remote.version !== record.version)
              throw Error("The walking record changed after deletion was requested.");
            const { data, error } = await table()
              .delete()
              .eq("user_id", userId)
              .eq("id", id)
              .eq("version", remote.version)
              .select("id");
            if (error || !data?.length) throw Error("Walking deletion changed elsewhere.");
          }
        } else if (remote) {
          if (remote.version === record.version) {
            const { data, error } = await table()
              .update({ ...record, version: record.version + 1 })
              .eq("user_id", userId)
              .eq("id", id)
              .eq("version", record.version)
              .select("id");
            if (error || !data?.length) throw Error("Walking update changed elsewhere.");
          } else {
            const { data, error } = await table().select("*").eq("user_id", userId).eq("id", id).single();
            if (
              error ||
              Object.keys(record).some(
                (k) => k !== "version" && !sameField(data[k], record[k as keyof ActivityRecord]),
              )
            )
              throw Error("Walking record changed elsewhere.");
          }
        } else if (record.version === 0) {
          const { error } = await table().insert({ ...record, user_id: userId, version: 1 });
          if (error) throw error;
        } else throw Error("This walking record was removed on another device.");
        if (localStorage.getItem(key) === null) return;
        const latest = read(),
          pending = { ...latest.pending },
          records = latest.records.filter((row) => row.id !== id);
        if (!change.delete) records.push({ ...record, version: record.version + 1 });
        if (JSON.stringify(pending[id]) === JSON.stringify(change)) delete pending[id];
        else if (pending[id] && !change.delete && pending[id].record.version === record.version)
          pending[id] = { ...pending[id], record: { ...pending[id].record, version: record.version + 1 } };
        const deferred = { ...latest.deferred };
        if (!hasDetails && !change.delete && change.record.walk_details)
          deferred[id] = { ...change.record, version: record.version + 1 };
        else delete deferred[id];
        write({ ...latest, records, pending, deferred });
      }
      const start = read();
      if (start.goalPending) {
        const { error } = await supabase.from("activity_goals").upsert({ user_id: userId, ...start.goals });
        if (error) throw error;
        if (localStorage.getItem(key) === null) return;
        const latest = read();
        if (JSON.stringify(latest.goals) === JSON.stringify(start.goals))
          write({ ...latest, goalPending: false });
      }
      const rows: ActivityRecord[] = [];
      for (let page = 0; ; page++) {
        const { data, error } = await table()
          .select("*")
          .eq("user_id", userId)
          .order("activity_date", { ascending: false })
          .order("id")
          .range(page * 250, page * 250 + 249);
        if (error) throw error;
        rows.push(
          ...data.map(({ user_id, ...row }) => {
            void user_id;
            return row as ActivityRecord;
          }),
        );
        if (data.length < 250) break;
      }
      const { data: goals, error: goalError } = await supabase
        .from("activity_goals")
        .select("steps,distance_m")
        .eq("user_id", userId)
        .maybeSingle();
      if (goalError) throw goalError;
      if (localStorage.getItem(key) === null) return;
      const latest = read(),
        remoteIds = new Set(rows.map((row) => row.id));
      for (const row of latest.records) {
        if (!remoteIds.has(row.id) && !latest.pending[row.id])
          localStorage.removeItem(localRouteKey(userId, row.id));
      }
      write({
        ...latest,
        records: rows,
        goals: latest.goalPending
          ? latest.goals
          : goals && Number.isFinite(goals.steps) && Number.isFinite(goals.distance_m)
            ? goals
            : defaultActivityGoals,
      });
      setError("");
    };
    const task = Promise.resolve(navigator.locks ? navigator.locks.request(key, run) : run())
      .then(() => undefined)
      .catch(() => setError("Activity sync unavailable. Your pending entries remain on this device."));
    active.set(key, task);
    try {
      await task;
    } finally {
      active.delete(key);
      setLoading(false);
    }
  }, [key, read, write, userId]);
  useEffect(() => {
    const refresh = () => setState(read());
    refresh();
    setLoading(false);
    void sync();
    const changed = (event: StorageEvent) => {
      if (event.key === key) refresh();
    };
    const localChanged = (event: Event) => {
      if ((event as CustomEvent<string>).detail === key) refresh();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("repmark-activity-change", localChanged);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("repmark-activity-change", localChanged);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [key, read, sync]);
  function save(record: ActivityRecord, remove = false) {
    try {
      const latest = read();
      write({
        ...latest,
        pending: { ...latest.pending, [record.id]: { record, ...(remove ? { delete: true as const } : {}) } },
      });
      void (active.get(key) ?? Promise.resolve()).then(() => sync());
      return true;
    } catch {
      setError("Could not save activity on this device.");
      return false;
    }
  }
  function saveGoals(goals: ActivityGoals) {
    try {
      write({ ...read(), goals, goalPending: true });
      void (active.get(key) ?? Promise.resolve()).then(() => sync());
    } catch {
      setError("Could not save activity goals.");
    }
  }
  function discardPending() {
    try {
      write({ ...read(), pending: {}, goalPending: false });
      void (active.get(key) ?? Promise.resolve()).then(() => sync());
    } catch {
      setError("Could not clear pending activity changes.");
    }
  }
  const records = new Map(state.records.map((row) => [row.id, row]));
  for (const [id, row] of Object.entries(state.deferred ?? {})) {
    const record = records.get(id);
    if (record) records.set(id, { ...record, walk_details: row.walk_details });
  }
  for (const { record, delete: removed } of Object.values(state.pending)) {
    if (removed) records.delete(record.id);
    else records.set(record.id, record);
  }
  return {
    records: [...records.values()].sort((a, b) => b.activity_date.localeCompare(a.activity_date)),
    goals: state.goals,
    detailsWaiting: Object.keys(state.deferred ?? {}).length,
    pending: Object.keys(state.pending).length,
    error,
    loading,
    sync,
    save,
    saveGoals,
    discardPending,
  };
}
