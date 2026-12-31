import { sameValue, mergeWorkoutChange, WorkoutConflict } from "./workout-merge";
import { pause } from "./workout-timing";
import { apiFetch } from "./api-fetch";
import { localDate, type SavedWorkout, type Workout } from "./workout-log";

export type LocalWorkout = SavedWorkout & { pending?: "save" | "delete"; conflict?: boolean };
export type Timer = { accumulated: number; runningSince: number | null };
export type WorkoutDraft = {workout: Workout; version: number; restUntil: number; timer?: Timer; restTarget?: number; autoPaused?: true; shelved?: boolean; lastSet?: string};
export type DraftRecovery = {id:string; capturedAt:string; draft:WorkoutDraft};
export type WorkoutLogState = {
  generation?: string;
  recoveries?: DraftRecovery[];
  draft: WorkoutDraft | null;
  stopwatch?: {timer:Timer; laps:number[]};
  entries: LocalWorkout[];
};
export const emptyLog: WorkoutLogState = {draft:null, entries:[]};

export function newTimedWorkout(now = Date.now()): WorkoutDraft {
  const date = new Date(now);
  return {
    workout: {
      id: crypto.randomUUID(), kind: "session", startedAt: date.toISOString(), date: localDate(date),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      title: "Workout", notes: "", minutes: 0, exercises: [],
    },
    timer: {accumulated: 0, runningSince: now}, version: 0, restUntil: 0,
  };
}

export async function openWorkoutFromVisit(userId: string) {
  return updateWorkoutStorage(userId, state => ({
    ...state,
    generation: state.generation ?? crypto.randomUUID(),
    draft: state.draft ?? newTimedWorkout(),
  }));
}

// Version 1 clients opened this database with an explicit version and could
// replace whole-account snapshots. Upgrading preserves the object store while
// preventing those old clients from reopening it after rollout.
const workoutDatabaseVersion=2;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open("ai-gym-workout-log",workoutDatabaseVersion);
    let blocked=false;
    request.onupgradeneeded=()=>{
      if(!request.result.objectStoreNames.contains("accounts"))request.result.createObjectStore("accounts");
    };
    request.onblocked=()=>{
      blocked=true;
      reject(new Error("Close other Repmark tabs and reload to update workout storage."));
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>db.close();
      if(blocked)db.close();
      else resolve(db);
    };
  });
}

export async function workoutStorage<T>(userId: string, operation: "get" | "delete") {
  const db=await openDatabase();
  return new Promise<T>((resolve,reject)=>{
    const tx = db.transaction("accounts", operation === "get" ? "readonly" : "readwrite");
    const store = tx.objectStore("accounts");
    const request = operation === "get" ? store.get(userId) : store.delete(userId);
    tx.oncomplete = () => {db.close(); resolve(request.result as T);};
    tx.onabort = () => {db.close(); reject(tx.error ?? request.error);};
  });
}

// Read and mutate within the same read/write transaction. IndexedDB serializes
// these transactions across tabs, including when the browser is offline.
export async function updateWorkoutStorage(userId:string, update:(latest:WorkoutLogState)=>WorkoutLogState):Promise<WorkoutLogState> {
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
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
    const result=await apiFetch("/api/workouts?page="+page,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:signal?AbortSignal.any([signal,timeout]):timeout});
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
