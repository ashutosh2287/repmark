import type { SavedWorkout, Workout } from "./workout-log";

export type LocalWorkout = SavedWorkout & { pending?: "save" | "delete"; conflict?: boolean };
export type Timer = { accumulated: number; runningSince: number | null };
export type WorkoutLogState = {
  draft: {workout: Workout; version: number; restUntil: number; timer?: Timer; restTarget?: number; shelved?: boolean; lastSet?: string} | null;
  stopwatch?: {timer:Timer; laps:number[]};
  entries: LocalWorkout[];
};
export const emptyLog: WorkoutLogState = {draft:null, entries:[]};

export function workoutStorage<T>(userId: string, operation: "get" | "put" | "delete" | "discardDraft", state?: WorkoutLogState) {
  return new Promise<T>((resolve,reject) => {
    const open = indexedDB.open("ai-gym-workout-log",1);
    open.onupgradeneeded = () => open.result.createObjectStore("accounts");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("accounts", operation === "get" ? "readonly" : "readwrite");
      const store = tx.objectStore("accounts");
      const request = operation === "get" || operation === "discardDraft" ? store.get(userId)
        : operation === "put" ? store.put(state,userId) : store.delete(userId);
      if (operation === "discardDraft") request.onsuccess = () => {
        const saved = request.result as WorkoutLogState | undefined;
        if (saved?.draft) store.put({...saved,draft:null},userId);
      };
      tx.oncomplete = () => {db.close(); resolve(request.result as T);};
      tx.onabort = () => {db.close(); reject(tx.error ?? request.error);};
    };
  });
}
