"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { dateSchema, localDate } from "./workout-log";

type Change = { visited: boolean; id: string };
type Snapshot = { visits: string[]; pending: Record<string,Change> };
const empty: Snapshot = { visits: [], pending: {} };
const activeSyncs = new Map<string,Promise<void>>();

export function useGymAttendance(userId?: string) {
  const key = `repmark-attendance:${userId}`;
  const current = useRef<Snapshot>(empty);
  const memoryOnly = useRef(false);
  const [snapshot,setSnapshot] = useState(empty);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [storageError,setStorageError] = useState("");

  const read = useCallback(()=>{
    if (memoryOnly.current) return current.current;
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null") as Snapshot | null;
      if (Array.isArray(value?.visits) && value.pending && typeof value.pending==="object") return value;
    } catch { /* The in-memory list remains usable for this visit. */ }
    return current.current;
  },[key]);

  const store = useCallback((next:Snapshot)=>{
    current.current=next;
    setSnapshot(next);
    try { localStorage.setItem(key,JSON.stringify(next)); memoryOnly.current=false; setStorageError(""); }
    catch { memoryOnly.current=true; setStorageError("This device could not store offline attendance changes."); }
  },[key]);

  const sync = useCallback(async ()=>{
    if (!userId || !navigator.onLine || activeSyncs.has(key)) return;
    setBusy(true);
    const run = async ()=>{
      // PostgREST builders retain filters. Use a fresh builder for each request.
      const table = () => supabase.from("gym_attendance");
      for (;;) {
        // Save the desired state so retrying after an interrupted request is safe.
        for (const [day,change] of Object.entries(read().pending)) {
          if (!dateSchema.safeParse(day).success || day > localDate()) throw Error("Invalid queued attendance date.");
          const result = change.visited
            ? await table().upsert({user_id:userId,visit_date:day},{onConflict:"user_id,visit_date",ignoreDuplicates:true}).abortSignal(AbortSignal.timeout(12000))
            : await table().delete().eq("user_id",userId).eq("visit_date",day).abortSignal(AbortSignal.timeout(12000));
          if (result.error) throw result.error;
          const latest = read();
          if (latest.pending[day]?.id!==change.id) continue;
          const pending = {...latest.pending};
          delete pending[day];
          const visits = new Set(latest.visits);
          if (change.visited) visits.add(day); else visits.delete(day);
          store({visits:[...visits],pending});
        }

        const visits: string[] = [];
        let cursor = "";
        for (;;) {
          const query = table().select("visit_date").eq("user_id",userId).order("visit_date").limit(500);
          if (cursor) query.gt("visit_date",cursor);
          const {data,error} = await query.abortSignal(AbortSignal.timeout(12000));
          if (error) throw error;
          visits.push(...data.map(row=>row.visit_date as string));
          // A server-side row limit can return fewer than 500 rows.
          const last = visits.at(-1);
          if (!data.length) break;
          if (!last || last <= cursor) throw Error("Attendance pagination did not advance.");
          cursor = last;
        }
        const pending = read().pending;
        store({visits,pending});
        if (!Object.keys(pending).length) break;
      }
      setError("");
    };
    const runLocked = async () => {
      if (navigator.locks) await navigator.locks.request(key,run);
      else await run();
    };
    const task = runLocked().catch(()=>setError("Attendance could not sync. Try again when connected."));
    activeSyncs.set(key,task);
    try { await task; } finally { activeSyncs.delete(key); setBusy(false); }
  },[key,read,store,userId]);

  useEffect(()=>{
    if (!userId) return;
    const refresh = ()=>{const saved=read();current.current=saved;setSnapshot(saved);};
    function onStorage(event: StorageEvent) { if (event.key===key) refresh(); }
    refresh();
    const previous = activeSyncs.get(key);
    if (previous) void previous.finally(()=>void sync()); else void sync();
    window.addEventListener("online",sync);
    window.addEventListener("focus",sync);
    window.addEventListener("storage",onStorage);
    return ()=>{window.removeEventListener("online",sync);window.removeEventListener("focus",sync);window.removeEventListener("storage",onStorage);};
  },[key,read,sync,userId]);

  function mark(day:string) {
    if (!userId || !dateSchema.safeParse(day).success || day>localDate()) return;
    const latest = read();
    if (latest.pending[day]?.visited ?? latest.visits.includes(day)) return;
    store({...latest,pending:{...latest.pending,[day]:{visited:true,id:crypto.randomUUID()}}});
    void sync();
  }

  const visits = new Set(snapshot.visits);
  for (const [day,change] of Object.entries(snapshot.pending)) {
    if (change.visited) visits.add(day); else visits.delete(day);
  }
  return {visits,mark,sync,busy,error,storageError,pending:Object.keys(snapshot.pending).length};
}
