import { sameValue, mergeWorkoutChange, WorkoutConflict } from "./workout-merge";
import { pause } from "./workout-timing";
import type { SavedWorkout, Workout } from "./workout-log";

export type LocalWorkout = SavedWorkout & { pending?: "save" | "delete"; conflict?: boolean };
export type Timer = { accumulated: number; runningSince: number | null };
export type WorkoutDraft = {workout: Workout; version: number; restUntil: number; timer?: Timer; restTarget?: number; shelved?: boolean; lastSet?: string};
export type DraftRecovery = {id:string; capturedAt:string; draft:WorkoutDraft};
export type WorkoutLogState = {
  generation?: string;
  recoveries?: DraftRecovery[];
  draft: WorkoutDraft | null;
  stopwatch?: {timer:Timer; laps:number[]};
  entries: LocalWorkout[];
};
export const emptyLog: WorkoutLogState = {draft:null, entries:[]};

export function workoutStorage<T>(userId: string, operation: "get" | "delete") {
  return new Promise<T>((resolve,reject) => {
    const open = indexedDB.open("ai-gym-workout-log",1);
    open.onupgradeneeded = () => open.result.createObjectStore("accounts");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("accounts", operation === "get" ? "readonly" : "readwrite");
      const store = tx.objectStore("accounts");
      const request = operation === "get" ? store.get(userId) : store.delete(userId);
      tx.oncomplete = () => {db.close(); resolve(request.result as T);};
      tx.onabort = () => {db.close(); reject(tx.error ?? request.error);};
    };
  });
}

// Read and mutate within the same read/write transaction. IndexedDB serializes
// these transactions across tabs, including when the browser is offline.
export function updateWorkoutStorage(userId:string, update:(latest:WorkoutLogState)=>WorkoutLogState):Promise<WorkoutLogState> {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("ai-gym-workout-log",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("accounts");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("accounts","readwrite");
      const store=tx.objectStore("accounts");
      const request=store.get(userId);
      let next:WorkoutLogState;
      let failure:unknown;
      request.onsuccess=()=>{
        try {
          next=update(request.result??emptyLog);
          store.put(next,userId);
        } catch(error) {failure=error;tx.abort();}
      };
      tx.oncomplete=()=>{db.close();resolve(next);};
      tx.onabort=()=>{db.close();reject(failure??tx.error??request.error);};
    };
  });
}

export function openWorkoutStorage(userId:string) {
  return updateWorkoutStorage(userId,state=>state.generation?state:{...state,generation:crypto.randomUUID()});
}

export async function persistWorkoutChange(userId:string,base:WorkoutLogState,proposed:WorkoutLogState) {
  let conflict=false;
  const state=await updateWorkoutStorage(userId,latest=>{
    if(base.generation!==latest.generation)throw Error("This local workout session has ended. Sign in again.");
    try {return mergeWorkoutChange(base,proposed,latest);}
    catch(error){
      if (!(error instanceof WorkoutConflict)) throw error;
      conflict=true;
      // Save the attempted draft separately. Never resurrect a finished,
      // replaced or discarded draft as a side effect of a stale write.
      const draft=proposed.draft??base.draft;
      if (!draft || sameValue(base.draft,proposed.draft)) return latest;
      const recoveries=latest.recoveries??[];
      if (recoveries.some(item=>sameValue(item.draft,draft))) return latest;
      const now=Date.now();
      const snapshot={...draft,timer:draft.timer?pause(draft.timer,now):undefined};
      return {...latest,recoveries:[...recoveries,{id:crypto.randomUUID(),capturedAt:new Date(now).toISOString(),draft:snapshot}]};
    }
  });
  return {state,conflict};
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
