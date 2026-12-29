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

export async function fetchWorkoutHistory(token:string,signal?:AbortSignal) {
  const entries:SavedWorkout[]=[];
  for(let page=0;;page++){
    const timeout=AbortSignal.timeout(12000);
    const result=await fetch("/api/workouts?page="+page,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:signal?AbortSignal.any([signal,timeout]):timeout});
    const data=await result.json();
    if(!result.ok) throw new Error(data.error??"Workout history is unavailable.");
    entries.push(...data.items);
    if(!data.more) return entries;
  }
}
export function mergeWorkoutHistory(server:SavedWorkout[],local:LocalWorkout[]){
  const merged=new Map(server.map(row=>[row.workout.id,row as LocalWorkout]));
  for(const row of local) if(row.pending) merged.set(row.workout.id,row);
  return [...merged.values()];
}
