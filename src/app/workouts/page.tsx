"use client";

import { workoutStorageChanged } from "@/lib/use-workout-presence";
import HoldVisit from "@/components/HoldVisit";
import { elapsed, pause, formatTime, workoutDuration, exerciseTimes, repeatSet } from "@/lib/workout-timing";
import AnimatedSelect from "@/components/AnimatedSelect";
import TrainingSheet from "@/components/TrainingSheet";
import FavoriteButton from "@/components/FavoriteButton";
import GymAttendance from "@/components/GymAttendance";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { useSession } from "@supabase/auth-helpers-react";
import { dateSchema, localDate, tracksTime, tracksWeight, workoutSchema, type SavedWorkout, type Workout, type WorkoutExercise, type WorkoutSet } from "@/lib/workout-log";
import { exerciseCatalog, exerciseCategories, exerciseNameKey, exerciseSearchRank, type ExerciseCategory } from "@/lib/exercise-catalog";
import { exerciseBodyPart, groupWorkoutHistory, movementKey, previousExerciseSessions, type PreviousExerciseSession } from "@/lib/workout-history";
import { AttendanceSyncStatus, useAttendance } from "@/components/AttendanceProvider";
import { makeWorkoutExport, downloadWorkoutExport } from "@/lib/workout-export";
import { sameValue } from "@/lib/workout-merge";
import { apiFetch } from "@/lib/api-fetch";
import { fetchWorkoutHistory, emptyLog, newTimedWorkout, workoutStorage, openWorkoutStorage, persistWorkoutChange, updateWorkoutStorage, type LocalWorkout, type WorkoutLogState, type Timer, type DraftRecovery } from "@/lib/workout-storage";

const blankSet = (side?: WorkoutSet["side"], warmup?: true): WorkoutSet => ({id:crypto.randomUUID(),reps:null,seconds:null,loadKg:null,done:false,...(side ? {side} : {}),...(warmup ? {warmup} : {})});
const formatDate = (date: string) => new Date(date+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});
const numeric = (value: string) => value === "" ? null : Number(value);
const exerciseKey = (exercise: Pick<WorkoutExercise,"mode"|"name"|"perSide">) => JSON.stringify([exercise.mode, !!exercise.perSide, exercise.name.toLowerCase()]);
const sideLabel = (side: WorkoutSet["side"]) => side === "left" ? "Left" : side === "right" ? "Right" : "";
function setLabel(exercise:WorkoutExercise, set:WorkoutSet, index:number) {
  if(set.drop)return "Drop "+exercise.sets.slice(0,index+1).filter(s=>s.drop && s.dropGroup===set.dropGroup).length;
  const count = exercise.sets.slice(0,index+1).filter(row=>!row.drop && row.side===set.side && row.warmup===set.warmup).length;
  return `${set.side ? sideLabel(set.side)+" · " : ""}${set.warmup ? "Warm-up" : "Set"} ${count}`;
}

function roundNumber(w:Workout,id:string){return [...new Set(w.exercises.flatMap(ex=>ex.sets.flatMap(s=>s.round?[s.round]:[])))].indexOf(id)+1;}

type Favorites = { workouts: string[]; exercises: string[] };
const emptyFavorites: Favorites = { workouts: [], exercises: [] };

export default function WorkoutsPage() {
  const session = useSession();
  return session ? <WorkoutLog key={session.user.id} user={session.user.id} token={session.access_token}/> : null;
}

function WorkoutLog({user,token}:{user:string;token:string}) {
  const [log,setLog] = useState(emptyLog);
  const current = useRef(emptyLog);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const syncing = useRef(false);
  const queued=useRef(0);
  const channel=useRef<BroadcastChannel|null>(null);
  const unsaved=useRef<WorkoutLogState|null>(null);
  const [exporting,setExporting]=useState(false);
  const [ready,setReady] = useState(false);
  const [storageOpenError,setStorageOpenError]=useState("");
  const [busy,setBusy] = useState(false);
  const [storageError,setStorageError] = useState("");
  const [message,setMessage] = useState("");
  const [syncIssues,setSyncIssues]=useState<Record<string,string>>({});
  const [syncMessage,setSyncMessage] = useState("");
  const [tab,setTab] = useState<"Today"|"History"|"Routines"|"Progress">("Today");
  const [date,setDate] = useState(localDate);
  const [filter,setFilter] = useState("");
  const [historyPart,setHistoryPart] = useState<ExerciseCategory | "all">("all");
  const [historyLimit,setHistoryLimit] = useState("10");
  const [from,setFrom] = useState("");
  const [to,setTo] = useState("");
  const [metric,setMetric] = useState("");
  const [exerciseName,setExerciseName] = useState("");
  const [mode,setMode] = useState<WorkoutExercise["mode"]>("weighted");
  const [category,setCategory] = useState("all");
  const [favorites,setFavorites] = useState(emptyFavorites);
  const [favoriteWorkouts,setFavoriteWorkouts] = useState(false);
  const [favoriteExercises,setFavoriteExercises] = useState(false);
  const [perSide,setPerSide] = useState(false);
  const [unit,setUnit] = useState<"kg"|"lb">("kg");
  const [collapsedExercises,setCollapsedExercises]=useState<string[]>([]);
  const [expandedDays,setExpandedDays]=useState<string[]>([]);
  const [expandedWorkouts,setExpandedWorkouts]=useState<string[]>([]);
  const historyScroll=useRef<number|null>(null);
  const [toolsOpen,setToolsOpen]=useState(false);
  const [exitOpen,setExitOpen] = useState(false);
  const [completion,setCompletion] = useState<{done:string;next?:string} | null>(null);
  useEffect(()=>{
    if (!completion) return;
    const id=window.setTimeout(()=>setCompletion(null),2200);
    return ()=>window.clearTimeout(id);
  },[completion]);
  const [deleteDay,setDeleteDay] = useState<{date:string;rows:LocalWorkout[];selected:string[]}|null>(null);
  const reducedMotion = useReducedMotion();
  const attendance = useAttendance();
  const favoritesKey = `repmark-favorites:${user}`;

  useEffect(()=>{
    if(process.env.NEXT_PUBLIC_REPMARK_NATIVE==="1" || process.env.NODE_ENV!=="production" || !navigator.onLine || !("serviceWorker" in navigator))return;
    let cancelled=false;
    const warm=()=>{
      if(!cancelled && navigator.serviceWorker.controller)
        void fetch("/workouts",{headers:{Accept:"text/html","X-Repmark-Warm-Shell":"1"},cache:"no-cache"}).catch(()=>undefined);
    };
    if(navigator.serviceWorker.controller)warm();
    else navigator.serviceWorker.addEventListener("controllerchange",warm,{once:true});
    return ()=>{cancelled=true;navigator.serviceWorker.removeEventListener("controllerchange",warm);};
  },[]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(favoritesKey) ?? "null");
      if (Array.isArray(saved?.workouts) && Array.isArray(saved?.exercises)) setFavorites(saved);
    } catch { /* Storage may be unavailable. */ }
  }, [favoritesKey]);

  function toggleFavorite(kind: keyof Favorites, key: string) {
    const items = favorites[kind];
    const next = {...favorites,[kind]: items.includes(key) ? items.filter(item=>item!==key) : [...items,key]};
    setFavorites(next);
    try { localStorage.setItem(favoritesKey, JSON.stringify(next)); }
    catch { setMessage("Favorites could only be saved for this visit."); }
  }

  const publish=useCallback((state:WorkoutLogState)=>{
    current.current=state;
    setLog(state);
  },[]);
  const commit=useCallback((update:(previous:WorkoutLogState)=>WorkoutLogState)=>{
    const base=current.current;
    const proposed=update(base);
    publish(proposed);
    const ticket=++queued.current;
    const stored=writes.current.catch(()=>undefined).then(async()=>{
      if(unsaved.current) return false;
      try {
        const result=await persistWorkoutChange(user,base,proposed);
        if(queued.current===ticket) publish(result.state);
        channel.current?.postMessage("changed");
        window.dispatchEvent(new Event(workoutStorageChanged));
        if(result.conflict) setStorageError("Another tab changed this workout. Review any recovered edits below and retry the action if needed.");
        else setStorageError("");
        return !result.conflict;
      } catch {
        unsaved.current=base;
        setStorageError("Browser storage could not save your changes. Keep this screen open and retry.");
        return false;
      }
    });
    writes.current=stored;
    return stored;
  },[user,publish]);

  async function retryStorage() {
    await writes.current;
    const base=unsaved.current;
    if(!base)return;
    const proposed=current.current;
    unsaved.current=null;
    publish(base);
    await commit(()=>proposed);
  }

  // Cloud operations mutate the latest durable state rather than writing a
  // cached editor snapshot. A stale response cannot acknowledge a newer edit.
  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current=true;
    setBusy(true);
    async function run(){
      await writes.current;
      if(unsaved.current) return;
      const generation=current.current.generation;
      const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
      const read=()=>workoutStorage<WorkoutLogState|undefined>(user,"get").then(state=>state??emptyLog);
      const atomic=async(update:(state:WorkoutLogState)=>WorkoutLogState)=>{
        const ticket=queued.current;
        await updateWorkoutStorage(user,state=>{
          if(state.generation!==generation)throw Error("This local workout session has ended.");
          return update(state);
        });
        await writes.current;
        const latest=await read();
        if(ticket===queued.current && !unsaved.current)publish(latest);
        channel.current?.postMessage("changed");
      };
      const issues:Record<string,string>={};
      setSyncIssues({});
      let conflict=false;
      let groupsSupported=false;
      const initial=await read();
      if(initial.generation!==generation)return;
      for(const entry of initial.entries.filter(row=>row.pending)){
        const currentRow=(await read()).entries.find(row=>row.workout.id===entry.workout.id);
        if(!sameValue(currentRow,entry))continue;
        try{
          let version=entry.version;
          if(entry.pending==="delete" && !version){
            const remote=(await fetchWorkoutHistory(token)).find(row=>row.workout.id===entry.workout.id);
            if(!remote){
              await atomic(state=>({...state,entries:state.entries.filter(row=>!sameValue(row,entry))}));
              continue;
            }
            version=remote.version;
          }
          const method=entry.pending==="delete"?"DELETE":entry.version?"PUT":"POST";
          if(method!=="DELETE" && !groupsSupported && entry.workout.exercises.some(ex=>ex.sets.some(s=>s.round || s.dropGroup))){
            const capabilities=await apiFetch("/api/workouts?view=capabilities",{headers,cache:"no-store",signal:AbortSignal.timeout(12000)});
            groupsSupported=capabilities.ok && (await capabilities.json()).groupedSets===true;
            if(!groupsSupported)throw Error("Server update required for drop sets and supersets.");
          }
          const suffix=method==="POST"?"":"?id="+entry.workout.id;
          const result=await apiFetch("/api/workouts"+suffix,{method,headers:{...headers,"If-Match":String(version)},cache:"no-store",signal:AbortSignal.timeout(12000),
            body:method==="DELETE"?undefined:JSON.stringify(entry.workout)});
          if(result.status===409 || result.status===412){
            conflict=true;
            await atomic(state=>({...state,entries:state.entries.map(row=>sameValue(row,entry)?{...row,conflict:true}:row)}));
            continue;
          }
          if(!result.ok)throw new Error((await result.json().catch(()=>null))?.error??"Cloud sync is unavailable.");
          const saved:SavedWorkout|null=method==="DELETE"?null:await result.json();
          if(method!=="DELETE" && (!saved || !Number.isInteger(saved.version) || saved.version<=version ||
            !sameValue(saved.workout,entry.workout))){
            throw Error("Server did not confirm this edit. Your changes are still on this device.");
          }
          await atomic(state=>({...state,entries:state.entries.flatMap(row=>{
            if(row.workout.id!==entry.workout.id)return [row];
            if(sameValue(row,entry))return saved?[saved]:[];
            // A newer pending update must remain queued. Acknowledging the
            // earlier version only advances its base version when possible.
            if(saved && row.pending && row.version===entry.version)return [{...row,version:saved.version}];
            return [row];
          })}));
        }catch(error){
          issues[entry.workout.id]=error instanceof TypeError || (error instanceof Error && error.name==="TimeoutError")
            ? "Connection interrupted. Retry sync."
            : error instanceof Error ? error.message : "Cloud sync is unavailable.";
          setSyncIssues({...issues});
        }
      }
      const beforeFetch=await read();
      const server=await fetchWorkoutHistory(token);
      await atomic(state=>{
        const merged=new Map(server.map(row=>[row.workout.id,row as LocalWorkout]));
        for(const row of state.entries){
          const before=beforeFetch.entries.find(item=>item.workout.id===row.workout.id);
          if(row.pending || !sameValue(before,row))merged.set(row.workout.id,row);
        }
        for(const before of beforeFetch.entries)if(!state.entries.some(row=>row.workout.id===before.workout.id))merged.delete(before.workout.id);
        return {...state,entries:[...merged.values()]};
      });
      const remaining=(await read()).entries.some(row=>row.pending);
      setSyncMessage(conflict?"Some workouts need a sync decision."
        : Object.keys(issues).length ? "Some workouts are still saved on this device."
        : remaining ? "More changes are waiting to sync." : "Synced");
    }
    try{
      if(navigator.locks)await navigator.locks.request("repmark-workout-sync:"+user,run);
      else await run();
    }catch(error){setSyncMessage(error instanceof Error?error.message:"Cloud sync is unavailable.");}
    finally{syncing.current=false;setBusy(false);}
  },[user,token,publish]);

  useEffect(()=>{
    let cancelled = false;
    openWorkoutStorage(user).then(state=>{
      if (cancelled) return;
      if(state) {current.current=state;setLog(state);}
      setReady(true);
    }).catch(error=>{
      if(!cancelled)setStorageOpenError(error instanceof Error && error.message.startsWith("Close other Repmark tabs")
        ? error.message : "Workout storage is unavailable. Reload to try again.");
    });
    return ()=>{cancelled=true;};
  },[user]);
  useEffect(()=>{
    if(!ready)return;
    let closed=false;
    const refresh=async()=>{
      const ticket=queued.current;
      await writes.current;
      if(unsaved.current)return;
      const latest=await workoutStorage<WorkoutLogState|undefined>(user,"get").catch(()=>undefined);
      if(!closed && ticket===queued.current && latest)publish(latest);
    };
    const bus=typeof BroadcastChannel!=="undefined"?new BroadcastChannel("repmark-workout:"+user):null;
    channel.current=bus;
    if(bus)bus.onmessage=()=>void refresh();
    window.addEventListener("focus",refresh);
    window.addEventListener(workoutStorageChanged,refresh);
    void refresh();
    return ()=>{closed=true;bus?.close();channel.current=null;window.removeEventListener("focus",refresh);window.removeEventListener(workoutStorageChanged,refresh);};
  },[ready,user,publish]);
  useEffect(()=>{
    if (!ready) return;
    void sync();
    const online = () => void sync();
    window.addEventListener("online",online);
    return ()=>window.removeEventListener("online",online);
  },[ready,sync]);
  const draft = log.draft;
  const paused = draft?.timer?.runningSince === null;
  const allSets = draft?.workout.exercises.flatMap(ex=>ex.sets) ?? [];
  const activeSet = allSets.find(set=>!set.done && set.startMs !== undefined);
  const lastSet = allSets.find(set=>set.id===draft?.lastSet && set.done);
  const restingSet = draft?.timer && !activeSet && lastSet?.endMs!==undefined &&
    !allSets.some(s=>!s.done && ((lastSet.dropGroup && s.dropGroup===lastSet.dropGroup) || (lastSet.round && s.round===lastSet.round))) ? lastSet : undefined;
  const watch = log.stopwatch ?? {timer:{accumulated:0,runningSince:null},laps:[]};
  async function discard() {
    if (!window.confirm("Discard this unfinished draft?")) return;
    if(await commit(state=>({...state,draft:null}))){setExitOpen(false);setMessage("Draft discarded.");}
  }
  function changeClock(action:"pause"|"resume"|"shelve") {
    const now=Date.now();
    setExitOpen(false);
    void commit(state=>{
      const d=state.draft;
      if (!d) return state;
      const timer=d.timer && (action==="resume" ? {...d.timer,runningSince:d.timer.runningSince ?? now} : pause(d.timer,now));
      return {...state,draft:{...d,timer,autoPaused:undefined,shelved:action==="shelve"}};
    });
  }
  function stopwatch(action:"toggle"|"lap"|"reset") {
    const now=Date.now();
    void commit(state=>{
      const previous=state.stopwatch ?? {timer:{accumulated:0,runningSince:null},laps:[]};
      const {timer,laps}=previous;
      if(action==="lap") return {...state,stopwatch:{timer,laps:[...laps,elapsed(timer,now)]}};
      if(action==="reset") return {...state,stopwatch:undefined};
      return {...state,stopwatch:{laps,timer:timer.runningSince===null ? {...timer,runningSince:now} : pause(timer,now)}};
    });
  }
  const records = useMemo(()=>log.entries.filter(row=>row.pending!=="delete"),[log.entries]);
  const sessions = useMemo(()=>records.filter(row=>row.workout.kind==="session")
    .sort((a,b)=>b.workout.date.localeCompare(a.workout.date)),[records]);
  const pending = log.entries.filter(row=>row.pending).length;
  const conflicts = log.entries.filter(row=>row.conflict);
  async function resolveConflict(row:LocalWorkout, keepCopy:boolean) {
    if (busy) return;
    const resolved=await commit(state=>({...state,entries:state.entries.flatMap(item=>{
      if (item.workout.id!==row.workout.id) return [item];
      return keepCopy ? [{workout:{...item.workout,id:crypto.randomUUID()},version:0,pending:"save" as const}] : [];
    })}));
    if(resolved)void sync();
  }
  const pickedDate = dateSchema.safeParse(date).success ? date : localDate();
  function edit(work:(workout:Workout)=>Workout) {
    void commit(state=>state.draft ? {...state,draft:{...state.draft,workout:work(state.draft.workout)}} : state);
  }
  function begin(kind:Workout["kind"],source?:LocalWorkout,update=false) {
    if (draft && !window.confirm("Replace the current unfinished workout?")) return;
    if(update && tab==="History")historyScroll.current=window.scrollY;
    setCollapsedExercises([]);
    setMessage("");
    if(kind==="session" && !source && !update && pickedDate===localDate()){
      setExitOpen(false);
      void commit(state=>({...state,draft:newTimedWorkout()}));
      return;
    }
    const copy = source?.workout;
    const workout: Workout = update && copy ? copy : {
      id:crypto.randomUUID(),kind,startedAt:new Date().toISOString(),date:pickedDate,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,
      title:copy?.title ?? (kind==="routine" ? "My routine" : "Workout"),notes:copy?.notes ?? "",
      minutes:0,exercises:copy?.exercises.map(ex=>({...ex,id:crypto.randomUUID(),
        sets:ex.sets.map(repeatSet)})) ?? [],
    };
    const now=Date.now();
    setExitOpen(false);
    const timer=kind==="session" && !update && pickedDate===localDate() ? {accumulated:0,runningSince:now} : undefined;
    void commit(state=>({...state,draft:{workout,timer,version:update ? source?.version ?? 0 : 0,restUntil:0}}));
  }
  function changeExercise(id:string,update:(ex:WorkoutExercise)=>WorkoutExercise) {
    edit(workout=>({...workout,exercises:workout.exercises.map(ex=>ex.id===id ? update(ex) : ex)}));
  }
  function changeSet(exId:string,id:string,patch:Partial<WorkoutSet>) {
    changeExercise(exId,ex=>({...ex,sets:ex.sets.map(set=>set.id===id ? {...set,...patch} : set)}));
  }
  function addSets(exercise:WorkoutExercise, sides:WorkoutSet["side"][], warmup?: true) {
    changeExercise(exercise.id, ex=>{
      const added = sides.slice(0,Math.max(0,50-ex.sets.length)).map(side=>{
        const previous=ex.sets.findLast(set=>!set.drop && set.side===side && set.warmup===warmup);
        return previous ? {...repeatSet(previous),round:undefined,dropGroup:undefined} : blankSet(side,warmup);
      });
      return {...ex,sets: warmup ? [...ex.sets.filter(set=>set.warmup),...added,...ex.sets.filter(set=>!set.warmup)] : [...ex.sets,...added]};
    });
  }
  function addDrop(ex:WorkoutExercise, parent:WorkoutSet) {
    changeExercise(ex.id,current=>{
      if(current.sets.length>=50)return current;
      const group=parent.dropGroup??crypto.randomUUID();
      const sets=current.sets.map(row=>row.id===parent.id?{...row,dropGroup:group}:row);
      const index=sets.findLastIndex(row=>row.dropGroup===group);
      sets.splice(index+1,0,{...repeatSet(sets[index]),drop:true,loadKg:null,reps:null});
      return {...current,sets};
    });
  }
  function linkRound(first:WorkoutSet, secondId:string){
    const group=first.round??crypto.randomUUID();
    edit(w=>({...w,exercises:w.exercises.map(ex=>{
      const members=ex.sets.filter(s=>s.id===first.id || s.id===secondId);
      return {...ex,sets:ex.sets.map(s=>members.some(m=>m.id===s.id || (m.dropGroup && m.dropGroup===s.dropGroup))?{...s,round:group}:s)};
    })}));
  }
  function addRound(round:string){
    const id=crypto.randomUUID();
    edit(w=>{
      if(w.exercises.some(ex=>ex.sets.length+ex.sets.filter(s=>s.round===round).length>50))return w;
      return {...w,exercises:w.exercises.map(ex=>{
        const groups=new Map<string,string>();
        const added=ex.sets.filter(s=>s.round===round).map(s=>{
          if(s.dropGroup && !groups.has(s.dropGroup))groups.set(s.dropGroup,crypto.randomUUID());
          return {...repeatSet(s),round:id,dropGroup:s.dropGroup?groups.get(s.dropGroup):undefined};
        });
        return {...ex,sets:[...ex.sets,...added]};
      })};
    });
  }
  function startSet(ex:WorkoutExercise,set:WorkoutSet) {
    if (!draft?.timer || paused || activeSet || set.done) return;
    const now=Date.now();
    const startMs=elapsed(draft.timer,now);
    setMessage("");
    changeSet(ex.id,set.id,{startMs,previousSet:lastSet?.id});
  }
  function toggleSet(exercise:WorkoutExercise,set:WorkoutSet) {
    if (!set.done && set.startMs===undefined && (tracksTime(exercise.mode) ? !set.seconds : !set.reps)) {
      setMessage(tracksTime(exercise.mode) ? "Enter seconds before marking this set done." : "Enter reps before marking this set done.");
      return;
    }
    if(!set.done && set.drop && !exercise.sets.find(s=>!s.drop && s.dropGroup===set.dropGroup)?.done){
      setMessage("Complete the main set before its drops.");return;
    }
    if(set.done && !set.drop && set.dropGroup && exercise.sets.some(s=>s.drop && s.done && s.dropGroup===set.dropGroup)){
      setMessage("Unmark the drops before the main set.");return;
    }
    setMessage("");
    const now=Date.now();
    if (paused || (activeSet && activeSet.id!==set.id)) return;
    if (set.done) setCompletion(null);
    else {
      const remaining = allSets.filter(row=>!row.done && row.id!==set.id);
      const next = (set.dropGroup && remaining.find(row=>row.dropGroup===set.dropGroup)) ||
        (set.round && remaining.find(row=>row.round===set.round)) ||
        exercise.sets.slice(exercise.sets.findIndex(row=>row.id===set.id)+1).find(row=>!row.done) ||
        remaining[0];
      setCompletion({done:set.id,next:next?.id});
    }
    const endMs=draft?.timer ? elapsed(draft.timer,now) : undefined;
    void commit(state=>{
      const d=state.draft;
      if (!d) return state;
      const exercises=d.workout.exercises.map(ex=>({...ex,sets:ex.sets.map(row=>{
        if(row.id===set.id) return {...row,done:!set.done,
          seconds:!set.done && tracksTime(ex.mode) && row.seconds===null && row.startMs!==undefined && endMs!==undefined
            ? Math.max(1,Math.round((endMs-row.startMs)/1000)) : row.seconds,
          endMs:set.done ? undefined : endMs,
          startMs:set.done ? undefined : row.startMs,previousSet:set.done ? undefined : row.previousSet};
        if(set.done && row.previousSet===set.id) return {...row,previousSet:undefined};
        return row;
      })}));
      return {...state,draft:{...d,lastSet:set.done ? (d.lastSet===set.id ? undefined : d.lastSet) : set.id,workout:{...d.workout,exercises}}};
    });
  }
  async function save() {
    if (!draft || busy) return;
    if (activeSet) return setMessage("Complete or remove the running set before finishing.");
    const durationMs=draft.timer ? elapsed(draft.timer,Date.now()) : draft.workout.durationMs;
    const workout = {...draft.workout,durationMs,minutes:durationMs===undefined ? draft.workout.minutes : Math.min(1440,Math.round(durationMs/60000)),exercises:draft.workout.exercises.map(ex=>({...ex,
      sets:ex.sets.filter(set=>draft.workout.kind==="routine" || set.done)})).filter(ex=>ex.sets.length)};
    if (!workout.exercises.length) return setMessage("Mark at least one valid set done before finishing.");
    const parsed = workoutSchema.safeParse(workout);
    if (!parsed.success) return setMessage(parsed.error.issues[0].message);
    if (JSON.stringify(parsed.data).length>24000) return setMessage("Shorten the workout before saving.");
    const returnToHistory=historyScroll.current!==null && tab==="History";
    const previous = current.current.entries.find(row=>row.workout.id===parsed.data.id);
    const entry:LocalWorkout = {workout:parsed.data,version:draft.version,createdAt:previous?.createdAt ?? new Date().toISOString(),pending:"save"};
    try {
      if(!await commit(state=>({...state,draft:null,entries:[entry,...state.entries.filter(row=>row.workout.id!==entry.workout.id)]})))return;
      setDate(entry.workout.date);
      setTab(returnToHistory ? "History" : entry.workout.kind==="routine" ? "Routines" : "Today");
      setMessage((entry.workout.kind==="session" ? "Workout finished · "+workoutDuration(entry.workout)+". " : "")+(navigator.onLine ? "Saved on this device. Syncing to your account…" : "Saved on this device. Waiting for connection."));
      void sync();
    } catch {

      setMessage("The workout was not saved. Your entries are still open.");
    }
  }
  async function remove(row:LocalWorkout) {
    if (busy || !window.confirm("Delete "+row.workout.title+"?")) return;
    try {
      const removed=await commit(state=>({...state,entries:state.entries.flatMap(item=>item.workout.id!==row.workout.id
        ? [item] : [{...item,pending:"delete" as const}])}));
      if(removed)void sync();
    } catch { setMessage("Could not persist the deletion on this device."); }
  }
  function openDayDeletion(day:string) {
    const rows=current.current.entries.filter(row=>row.pending!=="delete"&&row.workout.kind==="session"&&row.workout.date===day);
    setDeleteDay({date:day,rows,selected:rows.map(row=>row.workout.id)});
  }
  async function confirmDayDeletion() {
    if(!deleteDay || busy)return;
    const {date:day,rows,selected}=deleteDay;
    const latest=current.current.entries.filter(row=>row.pending!=="delete"&&row.workout.kind==="session"&&row.workout.date===day);
    if(!sameValue(rows,latest)) {setMessage("The workouts for this date changed. Review the day again before deleting.");openDayDeletion(day);return;}
    const ids=new Set(selected);
    if(!ids.size)return;
    if(!await commit(state=>({...state,entries:state.entries.map(row=>ids.has(row.workout.id)&&row.workout.kind==="session"&&row.workout.date===day?{...row,pending:"delete" as const}:row)})))return;
    const next={...favorites,workouts:favorites.workouts.filter(id=>!ids.has(id))};
    setFavorites(next);
    try{localStorage.setItem(favoritesKey,JSON.stringify(next));}catch{}
    setDeleteDay(null);
    setMessage("Selected date records removed on this device. "+(navigator.onLine?"Syncing to your account…":"Waiting for connection."));
    void sync();
  }
  function resolveRecovery(recovery:DraftRecovery,restore:boolean) {
    if(restore && draft){setMessage("Finish or discard the current draft before opening recovered edits.");return;}
    if(!restore && !window.confirm("Delete these recovered edits?"))return;
    const saved=structuredClone(recovery.draft);
    const now=Date.now();
    if(saved.timer)saved.timer=pause(saved.timer,now);
    // A recovered snapshot is opened deliberately and saved under a new ID.
    // This keeps a previously finished workout from being overwritten.
    saved.workout.id=crypto.randomUUID();
    saved.version=0;
    void commit(state=>({...state,draft:restore?saved:state.draft,recoveries:state.recoveries?.filter(item=>item.id!==recovery.id)}));
  }
  async function exportWorkouts() {
    if(exporting)return;
    setExporting(true);
    try {
      // Fetch all cloud pages, then take the latest local snapshot including
      // any pending or recovered edits. Offline export remains available.
      const remote=navigator.onLine ? await fetchWorkoutHistory(token).catch(()=>null) : null;
      await writes.current;
      const local=await workoutStorage<WorkoutLogState|undefined>(user,"get").catch(()=>undefined);
      const snapshot=unsaved.current?current.current:local??current.current;
      const archive=makeWorkoutExport(snapshot,remote);
      if (!await downloadWorkoutExport(archive,localDate())) return;
      setMessage(remote?"Workout history exported with this device's pending changes and drafts.":"Device-only workout export downloaded. Connect to export all cloud workouts.");
    } catch {setMessage("Could not download the workout export. Try again.");}
    finally{setExporting(false);}
  }
  const options = new Map((tab==="Progress" && !draft ? sessions : []).flatMap(row=>row.workout.exercises.flatMap(ex=>{
    const key=exerciseKey(ex);
    const workSets=ex.sets.filter(set=>!set.warmup);
    const sides=ex.perSide ? [...new Set(workSets.map(set=>set.side))] : workSets.length ? [undefined] : [];
    return sides.map(side=>[JSON.stringify([key,side]),{key,side,mode:ex.mode,label:`${ex.name}${side?" · "+sideLabel(side):""}`} ] as const);
  })));
  const chosen = options.has(metric) ? metric : options.keys().next().value || "";
  const selectedMetric = options.get(chosen);
  const range = sessions.filter(({workout})=>(!from || workout.date>=from) && (!to || workout.date<=to));
  const tableRows = (tab==="Today" ? sessions.filter(row=>row.workout.date===pickedDate) : range.filter(({workout})=>
    [workout.title,...workout.exercises.map(ex=>ex.name)].some(name=>name.toLowerCase().includes(filter.trim().toLowerCase()))))
    .filter(row=>!favoriteWorkouts || favorites.workouts.includes(row.workout.id));
  const historyDays = tab==="History" ? groupWorkoutHistory(tableRows,historyPart,historyLimit==="all" ? Infinity : Number(historyLimit)) : [];
  const trend = (tab==="Progress" && !draft ? range : []).flatMap(({workout})=>{
    const sets=workout.exercises.filter(ex=>exerciseKey(ex)===selectedMetric?.key).flatMap(ex=>ex.sets.filter(set=>!set.warmup && set.side===selectedMetric?.side));
    if(!sets.length) return [];
    const total=sets.reduce((sum,set)=>sum+(tracksTime(selectedMetric.mode)?set.seconds??0:set.reps??0),0);
    const volume=selectedMetric.mode==="weighted" && sets.some(set=>set.loadKg!==null)
      ? sets.reduce((sum,set)=>sum+(set.loadKg??0)*(set.reps??0),0) : null;
    const loads=sets.flatMap(set=>set.loadKg===null?[]:[set.loadKg]);
    const maxLoad=loads.length?Math.max(...loads):null;
    return [{workout,total,volume,maxLoad,setCount:sets.filter(s=>!s.drop).length}];
  });
  const peak = Math.max(1,...trend.map(point=>point.total));
  const catalogMatch=exerciseCatalog.find(ex=>exerciseNameKey(ex.name)===exerciseNameKey(exerciseName));
  const canonicalName=catalogMatch?.name ?? exerciseName.trim();
  const draftId=draft?.workout.id, draftDate=draft?.workout.date, startedAt=draft?.workout.startedAt;
  const historyIndex=useMemo(()=>draftId ? previousExerciseSessions(log.entries,draftId,draftDate,startedAt) : new Map<string,PreviousExerciseSession>(),
    [log.entries,draftId,draftDate,startedAt]);
  const previousBlocks=historyIndex.get(movementKey(canonicalName))?.exercises;
  const recent=previousBlocks?.[0];
  const [preview,setPreview]=useState<{name:string;id?:string}|null>(null);
  const past=preview && historyIndex.get(movementKey(preview.name));
  const destination=preview && draft?.workout.exercises.find(ex=>preview.id ? ex.id===preview.id : movementKey(ex.name)===movementKey(preview.name));
  const previousRows=past?.exercises.flatMap(ex=>ex.sets) ?? [];
  const existingRows=destination?.sets.filter(set=>set.done || set.startMs!==undefined || set.reps!==null || set.seconds!==null || set.loadKg!==null) ?? [];
  const compatible=past?.exercises.every(ex=>ex.mode===(destination?.mode??mode) && !!ex.perSide===(destination?!!destination.perSide:perSide));
  const cannotCopy=!compatible ? "The previous session used a different tracking format." :
    existingRows.length+previousRows.length>50 ? "This would exceed 50 sets for one exercise." :
    !destination && draft?.workout.exercises.length>=50 ? "This workout already has 50 exercises." : "";
  function copyPrevious() {
    if (!past || !preview || cannotCopy || !draft) return;
    const id=destination?.id ?? crypto.randomUUID();
    const groups=new Map<string,string>();
    const sets=[...existingRows,...previousRows.map(row=>{
      if(row.dropGroup && !groups.has(row.dropGroup))groups.set(row.dropGroup,crypto.randomUUID());
      return {...repeatSet(row),round:undefined,dropGroup:row.dropGroup?groups.get(row.dropGroup):undefined};
    })];
    if(destination) changeExercise(id,ex=>({...ex,sets}));
    else edit(w=>({...w,exercises:[...w.exercises,{id,name:preview.name,mode,perSide,bodyPart:past.exercises[0].bodyPart,sets}]}));
    if(!preview.id){setExerciseName("");setPerSide(false);}
    setPreview(null);
    requestAnimationFrame(()=>{const card=document.getElementById("exercise-"+id);card?.focus({preventScroll:true});card?.scrollIntoView({behavior:reducedMotion?"instant":"smooth",block:"start"});});
  }
  useEffect(()=>{
    if(!draftId)return;
    try{
      const key="repmark-open-exercise:"+user;
      if(sessionStorage.getItem(key)!==draftId)return;
      sessionStorage.removeItem(key);
      const exercises=current.current.draft?.workout.exercises;
      const target=exercises?.find(ex=>ex.sets.some(s=>!s.done && s.startMs!==undefined)) ??
        exercises?.find(ex=>ex.sets.some(s=>!s.done));
      if(target) document.getElementById("exercise-"+target.id)?.scrollIntoView({block:"start"});
    }catch{}
  },[draftId,user]);
  useEffect(()=>{
    if(draftId || tab!=="History" || historyScroll.current===null)return;
    const y=historyScroll.current;
    const frame=requestAnimationFrame(()=>{window.scrollTo(0,y);historyScroll.current=null;});
    return ()=>cancelAnimationFrame(frame);
  },[draftId,tab]);

  const catalogOptions=useMemo(()=>{
    const preferred=new Map([...new Set([...favorites.exercises,...sessions.slice(0,12).flatMap(row=>row.workout.exercises.map(ex=>ex.name))].map(movementKey))].map((name,i)=>[name,i]));
    return exerciseCatalog.filter(ex=>(category==="all" || ex.category===category) && (!favoriteExercises || favorites.exercises.includes(ex.name))).sort((a,b)=>(preferred.get(movementKey(a.name))??Infinity)-(preferred.get(movementKey(b.name))??Infinity));
  },[favorites.exercises,sessions,category,favoriteExercises]);

  function chooseExerciseName(name:string) {
    setExerciseName(name);
    const match=exerciseCatalog.find(ex=>exerciseNameKey(ex.name)===exerciseNameKey(name));
    if(match){setMode(match.mode);setPerSide(match.perSide);}
  }

  function addExercise() {
    const name=canonicalName;
    if (!name) return;
    edit(workout=>({...workout,exercises:[...workout.exercises,{
      id:crypto.randomUUID(),name,mode,...(perSide ? {perSide:true} : {}),...(recent?.bodyPart ? {bodyPart:recent.bodyPart} : {}),
      sets:perSide ? [blankSet("left"),blankSet("right")] : [blankSet()],
    }]}));
    setExerciseName("");
    setPerSide(false);
  }

  function syncLabel(row:LocalWorkout){
    if(row.conflict)return "Review sync conflict";
    if(busy)return "Syncing…";
    if(syncMessage==="Waiting for connection")return syncMessage;
    return syncIssues[row.workout.id]??"Pending sync";
  }

  function workoutDetails(row: LocalWorkout) {
    return <>
      <ul className="gym-workout-exercises">
        {row.workout.exercises.map(ex=><li key={ex.id} className="gym-exercise-panel">
          <ExerciseHeading exercise={ex}/>
          <SetBars exercise={ex} unit={unit} showTiming={row.workout.kind==="session"}
            roundLabel={id=>"Superset round "+roundNumber(row.workout,id)}/>
          <TimingSummary exercise={ex} times={exerciseTimes(ex)}/>
        </li>)}
      </ul>
      {row.workout.notes && <p className="mt-3 whitespace-pre-wrap break-words">{row.workout.notes}</p>}
    </>;
  }

  function workoutActions(row: LocalWorkout) {
    return <div className="mt-3 flex flex-wrap gap-2">
        <button className="gym-secondary" onClick={()=>begin("session",row)}>{row.workout.kind==="routine"?"Start routine":"Repeat workout"}</button>
        <button className="gym-secondary" disabled={busy} onClick={()=>begin(row.workout.kind,row,true)}>Edit</button>
        {row.workout.kind==="session" && <button className="gym-secondary" onClick={()=>begin("routine",row)}>Make routine</button>}
        <button className="gym-secondary" disabled={busy} onClick={()=>void remove(row)}>Delete</button>
      </div>;
  }

  return <div className="space-y-5">
    <header><h1 className="gym-title">Workout Log</h1><p className="gym-subtitle">Log your training and track progress over time.</p></header>
    {storageOpenError ? <div className="gym-card space-y-3" role="alert">
      <p>{storageOpenError}</p><button type="button" className="gym-secondary" onClick={()=>window.location.reload()}>Reload Workout Log</button>
    </div> : !ready ? <p role="status">Loading your workouts…</p> : <>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span role="status">{busy ? "Syncing…" : [syncMessage,pending ? `${pending} pending on this device` : ""].filter(Boolean).join(" · ")}</span>
        <button type="button" className="gym-secondary" disabled={busy} onClick={()=>void sync()}>Sync now</button>

      </div>
      {conflicts.map(row=><div className="gym-card space-y-2" key={row.workout.id}>
        <p>{row.workout.title} changed on another device.</p>
        <div className="flex flex-wrap gap-2">
          <button className="gym-secondary" disabled={busy} onClick={()=>void resolveConflict(row,false)}>Use cloud version</button>
          {row.pending==="save" && <button className="gym-secondary" disabled={busy} onClick={()=>void resolveConflict(row,true)}>Keep my changes as a copy</button>}
        </div>
      </div>)}
      {storageError && <div role="alert" className="gym-error">{storageError}{unsaved.current && <button className="gym-secondary" onClick={()=>void retryStorage()}>Retry saving</button>}</div>}
      {log.recoveries?.map(recovery=><section className="gym-card space-y-2" key={recovery.id}>
        <h2>Recovered workout edits</h2><p>{recovery.draft.workout.title} · {new Date(recovery.capturedAt).toLocaleString()}</p>
        <p className="gym-subtitle">A concurrent change prevented these edits from being applied. Review the recovered draft before saving it as a separate workout.</p>
        <details><summary>View recovered sets</summary>{workoutDetails({workout:recovery.draft.workout,version:recovery.draft.version})}</details>
        <div className="flex flex-wrap gap-2"><button className="gym-secondary" disabled={!!draft} onClick={()=>resolveRecovery(recovery,true)}>Open recovered draft</button><button className="gym-secondary" onClick={()=>resolveRecovery(recovery,false)}>Delete recovery</button></div>
      </section>)}
      {(tab==="Today" || tab==="History") && <AttendanceSyncStatus/>}
      {message && <p role="status" className="gym-card text-sm">{message}</p>}
      <details className="gym-disclosure gym-workout-tools" open={toolsOpen} onToggle={e=>setToolsOpen(e.currentTarget.open)}><summary>Tools</summary>
      {toolsOpen && <div className="grid gap-3 pt-2"><button type="button" className="gym-secondary justify-self-start" disabled={exporting} onClick={()=>void exportWorkouts()}>{exporting?"Preparing export…":"Export workout history"}</button>
      <details className="gym-disclosure"><summary>Stopwatch · <WorkoutClock timer={watch.timer}>{formatTime}</WorkoutClock></summary>
        <div className="flex flex-wrap gap-2 py-2">
          <button className="gym-secondary" onClick={()=>stopwatch("toggle")}>{watch.timer.runningSince===null?"Start stopwatch":"Pause stopwatch"}</button>
          <button className="gym-secondary" disabled={watch.timer.runningSince===null} onClick={()=>stopwatch("lap")}>Lap</button>
          <button className="gym-secondary" onClick={()=>stopwatch("reset")}>Reset stopwatch</button></div>
        {!!watch.laps.length && <ol>{watch.laps.map((ms,i)=><li key={i}>Lap {i+1} · {formatTime(ms-(watch.laps[i-1]??0))} · Total {formatTime(ms)}</li>)}</ol>}
      </details>
      {draft && !draft.shelved && <details className="gym-workout-settings gym-disclosure"><summary>Workout details</summary><div className="space-y-4 pt-2">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="gym-field">Title<input maxLength={100} value={draft.workout.title} onChange={e=>edit(w=>({...w,title:e.target.value}))}/></label>
          {draft.workout.kind==="session" && <>
            <label className="gym-field">Workout date<input type="date" value={draft.workout.date} onChange={e=>edit(w=>({...w,date:e.target.value}))}/></label>
            <label className="gym-field">Workout duration (minutes){draft.timer
              ? <WorkoutClock timer={draft.timer}>{ms=><input type="number" min="0" max="1440" readOnly value={Math.round(ms/60000)}/>}</WorkoutClock>
              : <input type="number" min="0" max="1440" value={draft.workout.minutes} onChange={e=>edit(w=>({...w,minutes:Number(e.target.value),durationMs:undefined}))}/>}</label>
            <label className="gym-field">Rest after a set (seconds)<input type="number" min="0" max="600" value={draft.restTarget??90} onChange={e=>{const restTarget=Math.max(0,Math.min(600,Number(e.target.value)));void commit(s=>s.draft?{...s,draft:{...s.draft,restTarget}}:s);}}/></label>
          </>}
          <label className="gym-field">Weight unit<AnimatedSelect label="Weight unit" value={unit} onValueChange={selectedValue =>setUnit(selectedValue as typeof unit)}><option value="kg">kg</option><option value="lb">lb</option></AnimatedSelect></label>
        </div>
        <label className="gym-field">Notes<textarea maxLength={2000} value={draft.workout.notes} onChange={e=>edit(w=>({...w,notes:e.target.value}))}/></label>
        </div></details>}
      </div>}</details>
      {past && preview && <TrainingSheet title={preview.name} onClose={()=>setPreview(null)} actions={
        <button className="gym-primary" disabled={!!cannotCopy} onClick={copyPrevious}>{existingRows.length?"Append previous sets":"Copy these sets"}</button>}>
        <p className="gym-subtitle mb-3">Previous workout · {formatDate(past.date)}, {past.date.slice(0,4)}</p>
        <PreviousTable history={past} unit={unit}/>
        {cannotCopy && <p className="gym-subtitle mt-2">{cannotCopy}</p>}
      </TrainingSheet>}
      {draft?.shelved && <section className="gym-card flex flex-wrap gap-2"><button className="gym-primary" onClick={()=>changeClock("resume")}>Resume workout</button><button className="gym-secondary" onClick={discard}>Discard workout</button></section>}
      {draft && !draft.shelved ? <section className="gym-card space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-3"><h2>{draft.workout.kind==="routine" ? "Routine editor" : "Workout editor"}</h2>
          <button className="gym-secondary" onClick={()=>setExitOpen(true)}>Exit {draft.workout.kind==="routine"?"editor":"workout"}</button>
        </div>
        {attendance.checkedInWorkout===draft.workout.id && <p role="status" className="gym-checkin-cue"><span aria-hidden="true">✓</span> Visit recorded</p>}
        {exitOpen && <div role="group" aria-label="Exit options" className="flex gap-2 flex-wrap">
          <button className="gym-secondary" onClick={()=>changeClock("shelve")}>Save for later</button>
          <button className="gym-secondary" onClick={discard}>Discard {draft.workout.kind==="routine"?"draft":"workout"}</button>
          <button className="gym-secondary" onClick={()=>setExitOpen(false)}>Keep training</button></div>}
        {draft.autoPaused && <p role="status">Workout paused while you were away.</p>}
        {draft.timer && <div className="flex flex-wrap items-center gap-3"><strong data-checkin={attendance.checkedInWorkout===draft.workout.id && !paused} className="gym-workout-clock text-xl tabular-nums">Workout · <WorkoutClock timer={draft.timer}>{formatTime}</WorkoutClock></strong>
          <button className="gym-secondary" onClick={()=>changeClock(paused?"resume":"pause")}>{paused?"Resume workout":"Pause workout"}</button></div>}

        <AnimatePresence initial={false}>
          {draft.workout.exercises.map(ex=> <motion.div id={"exercise-"+ex.id} tabIndex={-1} key={ex.id} className="gym-exercise-panel scroll-mt-20" initial={reducedMotion ? false : {opacity:0,y:5}} animate={{opacity:1,y:0}}>
            <div className="gym-editor-title"><ExerciseHeading exercise={ex} showProgress={!!draft.timer}/>
              {ex.sets.length>0 && ex.sets.every(set=>set.done) && <button type="button" className="gym-secondary" aria-expanded={!collapsedExercises.includes(ex.id)} onClick={()=>setCollapsedExercises(ids=>ids.includes(ex.id)?ids.filter(id=>id!==ex.id):[...ids,ex.id])}>{collapsedExercises.includes(ex.id)?"Show sets":"Hide sets"}</button>}
            </div>
            {(!collapsedExercises.includes(ex.id) || ex.sets.some(set=>!set.done)) && <>
            {draft.workout.kind==="session" && <PreviousSets key={movementKey(ex.name)} history={historyIndex.get(movementKey(ex.name))}
              started={!!draft.timer && ex.sets.some(set=>set.startMs!==undefined)} unit={unit} onPreview={()=>setPreview({name:ex.name,id:ex.id})}/>}
            <details className="gym-exercise-options">
              <summary>Exercise options</summary>
              <div className="space-y-2 pt-2">
            <ExerciseNameEditor exercise={ex} onApply={(name,bodyPart)=>changeExercise(ex.id,current=>({...current,name,bodyPart}))}/>
            {!exerciseBodyPart({name:ex.name}) && <label className="gym-field max-w-56">Body part · optional
              <AnimatedSelect label={`Body part for ${ex.name}`} value={ex.bodyPart??""} onValueChange={value=>changeExercise(ex.id,current=>({...current,bodyPart:(value || undefined) as ExerciseCategory | undefined}))}>
                <option value="">Unassigned</option>{exerciseCategories.map(part=><option key={part} value={part}>{part}</option>)}
              </AnimatedSelect></label>}
                <button className="gym-secondary" aria-label={`Remove ${ex.name}`}
                  onClick={()=>edit(w=>({...w,exercises:w.exercises.filter(item=>item.id!==ex.id)}))}>Remove exercise</button>
              </div>
            </details>
            {ex.perSide && <p className="text-xs text-zinc-400">Left and right are logged independently.</p>}
            {ex.sets.map((set,index)=> <div key={set.id} className="gym-workout-set gym-set-editor" data-done={set.done} data-drop={set.drop || undefined} data-next={completion?.next===set.id && !activeSet && !set.done}>
              <div className="gym-set-editor-heading">
                <strong>{setLabel(ex,set,index)}</strong>
                {set.warmup && <span className="gym-set-badge">Warm-up</span>}
                {set.round && <span className="gym-set-badge">Superset round {roundNumber(draft.workout,set.round)}</span>}
              </div>
              <div className="gym-set-editor-fields">
              {tracksWeight(ex.mode) && <label className="gym-field flex-1 min-w-20">{ex.name.toLowerCase().startsWith("weighted ")?"Added weight":"Weight"} ({unit})<input inputMode="decimal" type="number" min="0" step="any" value={set.loadKg===null?"":unit==="kg"?set.loadKg:Number((set.loadKg/.45359237).toFixed(3))} onChange={e=>{const value=numeric(e.target.value);changeSet(ex.id,set.id,{loadKg:value===null?null:unit==="kg"?value:value*.45359237});}}/></label>}
              {tracksTime(ex.mode) ? <label className="gym-field flex-1 min-w-20">Seconds<input inputMode="numeric" type="number" min="1" step="1" value={set.seconds??""} onChange={e=>changeSet(ex.id,set.id,{seconds:numeric(e.target.value)})}/></label>
                : <label className="gym-field flex-1 min-w-16">Reps<input inputMode="numeric" type="number" min="1" step="1" value={set.reps??""} onChange={e=>changeSet(ex.id,set.id,{reps:numeric(e.target.value)})}/></label>}
              </div>
              <div className="gym-set-editor-actions">

              {draft.workout.kind==="session" && <button disabled={paused || (!!activeSet && activeSet.id!==set.id)} className={set.done?"gym-secondary":"gym-primary"} aria-pressed={set.done} onClick={()=>toggleSet(ex,set)}>{set.done?<><span className={completion?.done===set.id?"gym-completion-check":undefined}>✓</span> Done</>:activeSet?.id===set.id?<WorkoutClock timer={draft.timer}>{ms=>"Done · "+formatTime(ms-set.startMs)}</WorkoutClock>:"Mark done"}</button>}
              {draft.timer && !set.done && !activeSet && <button className="gym-secondary" disabled={paused} onClick={()=>startSet(ex,set)}>Time this {set.warmup?"warm-up":"set"}</button>}
              </div>
              {restingSet?.id===set.id && <WorkoutClock timer={draft.timer}>{ms=>{
                const rest=Math.max(0,ms-restingSet.endMs!);
                const target=(draft.restTarget??90)*1000;
                return <p className="gym-inline-rest font-semibold tabular-nums">Rest · {formatTime(rest)}{target>0 && (rest>=target?" · Target reached":" / "+formatTime(target))}{paused && " · Paused"}</p>;
              }}</WorkoutClock>}
              {!set.warmup && !set.drop && <details className="gym-exercise-options"><summary>Set options{set.round?" · Superset":""}</summary>
                <div className="flex flex-wrap items-end gap-2 py-2">
                {tracksWeight(ex.mode) && <button className="gym-secondary" disabled={ex.sets.length>=50} onClick={()=>addDrop(ex,set)}>Add drop</button>}
                <label className="gym-field">Superset with<select value="" onChange={e=>e.target.value && linkRound(set,e.target.value)}>
                  <option value="">Choose another exercise set</option>
                  {draft.workout.exercises.filter(other=>other.id!==ex.id && !(set.round && other.sets.some(s=>s.round===set.round))).flatMap(other=>other.sets.flatMap((s,i)=>s.drop || s.warmup || s.round?[]:[<option key={s.id} value={s.id}>{other.name} · {setLabel(other,s,i)}</option>]))}
                </select></label>
                {set.round && <><button className="gym-secondary" onClick={()=>addRound(set.round!)}>Add round</button>
                <button className="gym-secondary" onClick={()=>changeExercise(ex.id,e=>({...e,sets:e.sets.map(s=>s.round===set.round?{...s,round:undefined}:s)}))}>Unlink exercise</button></>}
                <button className="gym-secondary" aria-label={`Remove ${setLabel(ex,set,index)} for ${ex.name}`} onClick={()=>changeExercise(ex.id,prev=>({...prev,sets:prev.sets.filter(row=>row.id!==set.id && !(!set.drop && set.dropGroup && row.dropGroup===set.dropGroup))}))}>Remove set</button>
                </div></details>}
              {set.round && <small className="basis-full">Superset round {roundNumber(draft.workout,set.round)} · {draft.workout.exercises.filter(e=>e.sets.some(s=>s.round===set.round)).map(e=>e.name).join(" + ")}</small>}
              {(set.warmup || set.drop) && <button className="gym-secondary" aria-label={`Remove ${setLabel(ex,set,index)} for ${ex.name}`} onClick={()=>changeExercise(ex.id,prev=>({...prev,sets:prev.sets.filter(row=>row.id!==set.id && !(!set.drop && set.dropGroup && row.dropGroup===set.dropGroup))}))}>Remove set</button>}
            </div>)}
            <div className="flex flex-wrap gap-2">
              <button className="gym-secondary" disabled={ex.sets.length>=(ex.perSide?49:50)} onClick={()=>addSets(ex,ex.perSide?["left","right"]:[undefined])}>{ex.perSide?"Add both sides":"Add set"}</button>
              {ex.perSide && <><button className="gym-secondary" disabled={ex.sets.length>=50} onClick={()=>addSets(ex,["left"])}>+ Left</button><button className="gym-secondary" disabled={ex.sets.length>=50} onClick={()=>addSets(ex,["right"])}>+ Right</button></>}
              <button className="gym-secondary" disabled={ex.sets.length>=(ex.perSide?49:50)} onClick={()=>addSets(ex,ex.perSide?["left","right"]:[undefined],true)}>+ Warm-up set</button>
            </div>
            </>}
          </motion.div>)}
        </AnimatePresence>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="gym-field">Muscle group<AnimatedSelect label="Muscle group" value={category} onValueChange={setCategory}><option value="all">All exercises ({exerciseCatalog.length})</option>{exerciseCategories.map(group=><option key={group} value={group}>{group}</option>)}</AnimatedSelect></label>
          <div className="gym-field">
            <label htmlFor="workout-exercise-name">Exercise name</label>
            <div className="flex items-stretch gap-2"><AnimatedSelect editable id="workout-exercise-name" label="Exercise name" maxLength={100} value={exerciseName} onValueChange={chooseExerciseName} searchRank={exerciseSearchRank} emptyMessage={favoriteExercises ? "No matching favorites. Turn off Favorites to browse all exercises." : undefined}>{catalogOptions.map(({name})=><option key={name} value={name}>{name}</option>)}</AnimatedSelect>
              {catalogMatch && <FavoriteButton name={catalogMatch.name} pressed={favorites.exercises.includes(catalogMatch.name)} onToggle={()=>toggleFavorite("exercises",catalogMatch.name)}/>}
            </div>
            <label className="gym-filter-check"><input type="checkbox" checked={favoriteExercises} onChange={event=>setFavoriteExercises(event.target.checked)}/> Favorites only</label>
          </div>
          <label className="gym-field">Tracking type<AnimatedSelect label="Tracking type" value={mode} onValueChange={selectedValue =>setMode(selectedValue as typeof mode)}><option value="weighted">Weight and reps</option><option value="bodyweight">Bodyweight reps</option><option value="timed">Time</option><option value="weighted_timed">Weight and duration</option></AnimatedSelect></label>
          <label className="gym-field">Side tracking<AnimatedSelect label="Side tracking" value={perSide?"separate":"together"} onValueChange={value=>setPerSide(value==="separate")}><option value="together">Both together</option><option value="separate">Left and right separately</option></AnimatedSelect></label>
        </div>
        <div className="flex flex-wrap gap-2"><button className="gym-secondary" disabled={!exerciseName.trim()} onClick={()=>addExercise()}>Add exercise</button>
          {previousBlocks && <button className="gym-secondary" onClick={()=>setPreview({name:canonicalName})}>Show previous sets</button>}
        </div>
        <div className="gym-workout-save">
          <button type="button" className="gym-secondary" onClick={()=>document.getElementById("workout-exercise-name")?.focus()}>Find exercise</button>
          <button className="gym-primary" disabled={busy} onClick={()=>void save()}>{draft.workout.kind==="routine" ? "Save routine" : records.some(row=>row.workout.id===draft.workout.id) ? "Save changes" : "Finish workout"}</button>
        </div>
      </section> : <>
        <nav aria-label="Workout log views" className="gym-workout-tabs">{(["Today","History","Routines","Progress"] as const).map(view=>
          <button key={view} className={tab===view?"gym-primary":"gym-secondary"} aria-pressed={tab===view}
            onClick={()=>{setTab(view);setMessage("");if(view==="Today")setDate(localDate());}}>{view}</button>)}</nav>
        {tab==="Today" && <section className="gym-card space-y-3">
          <div className="flex flex-wrap gap-3 items-end">
            <label className="gym-field">Workout date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
            <button className="gym-primary" onClick={()=>begin("session")}>{pickedDate===localDate() ? "Start workout" : "Log past workout"}</button>
            {pickedDate<=localDate() && <HoldVisit key={pickedDate} recorded={attendance.visits.has(pickedDate)} today={pickedDate===localDate()} onMark={()=>attendance.mark(pickedDate)}/>}
            {(sessions.some(row=>row.workout.date===pickedDate))&&<button type="button" className="gym-secondary" onClick={()=>openDayDeletion(pickedDate)}>Delete day&apos;s workouts</button>}
          </div>
          <div className="gym-workout-days" aria-label="Last seven days">{Array.from({length:7},(_,i)=>{
            const d=new Date();d.setDate(d.getDate()-6+i);const day=localDate(d);
            return <button key={day} className="gym-secondary" aria-label={`${formatDate(day)}, ${sessions.filter(row=>row.workout.date===day).length} workouts`} aria-pressed={pickedDate===day} onClick={()=>setDate(day)}><span>{d.toLocaleDateString(undefined,{weekday:"short"})}</span><strong>{d.getDate()}</strong></button>;
          })}</div>
        </section>}
        {tab==="Progress" && <div className="grid gap-3 sm:grid-cols-3">
          <label className="gym-field">From<input type="date" value={from} max={to || undefined} onChange={e=>setFrom(e.target.value)}/></label>
          <label className="gym-field">To<input type="date" value={to} min={from || undefined} onChange={e=>setTo(e.target.value)}/></label>
        </div>}
        {tab==="Routines" && <button className="gym-primary" onClick={()=>begin("routine")}>Create routine</button>}
        {tab==="Progress" ? <section className="gym-card space-y-3"><h2>Exercise progress</h2><p className="text-sm text-zinc-400">Last 7 days · {sessions.filter(({workout})=>{const since=new Date();since.setDate(since.getDate()-6);return workout.date>=localDate(since)&&workout.date<=localDate();}).length} sessions</p>
          {options.size ? <><label className="gym-field">Exercise<AnimatedSelect label="Exercise" value={chosen} onValueChange={selectedValue =>setMetric(selectedValue)}>
            {[...options].map(([key,option])=><option key={key} value={key}>{option.label} · {option.mode==="weighted_timed"?"weight and time":option.mode}</option>)}</AnimatedSelect></label>
            {!trend.length && <p>No results in this date range.</p>}
            {trend.length>0 && <div className="space-y-1" aria-hidden="true">{trend.slice(0,10).reverse().map(({workout,total})=>
              <div key={workout.id} className="grid grid-cols-[5rem_1fr_3rem] items-center gap-2 text-xs">
                <span>{formatDate(workout.date)}</span><div className="h-2 rounded bg-zinc-800"><div className="h-full rounded bg-orange-500" style={{width:(total/peak*100)+"%"}}/></div><span>{total}</span>
              </div>)}</div>}
            <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Date</th><th>Sets</th><th>{tracksTime(selectedMetric.mode)?"Seconds":"Reps"}</th><th>{selectedMetric.mode==="weighted_timed"?"Max load (kg)":"Known-load volume (kg)"}</th></tr></thead><tbody>
              {trend.map(({workout,total,volume,maxLoad,setCount})=><tr className="border-t border-zinc-700" key={workout.id}>
                <td>{formatDate(workout.date)}</td><td>{setCount}</td><td>{total}</td><td>{(selectedMetric.mode==="weighted_timed"?maxLoad:volume)?.toFixed(1)??"—"}</td></tr>)}
            </tbody></table></div></> : <p>Finish a workout to see exercise progress here.</p>}
        </section> : tab==="Routines" ? <div className="space-y-3">
          {records.filter(row=>row.workout.kind==="routine").map(row=> <article key={row.workout.id} className="gym-card space-y-2">
            <h2>{row.workout.title}</h2>
            <details><summary>Exercises</summary>{workoutDetails(row)}</details>{workoutActions(row)}
          </article>)}
          {!records.some(row=>row.workout.kind==="routine") && <p className="gym-card">Save a routine to reuse your exercises and sets.</p>}
        </div> : tab==="History" ? <>
          <section className="gym-card min-w-0 space-y-3">
            <h2>Workout history</h2>
            <div className="gym-history-filters">
              <label className="gym-field">Body part<AnimatedSelect label="Body part" value={historyPart} onValueChange={value=>setHistoryPart(value as ExerciseCategory | "all")}><option value="all">All body parts</option>{exerciseCategories.map(part=><option key={part} value={part}>{part}</option>)}</AnimatedSelect></label>
              <label className="gym-field">Show<AnimatedSelect label="Show" value={historyLimit} onValueChange={setHistoryLimit}><option value="5">Last 5 days</option><option value="10">Last 10 days</option><option value="all">All matches</option></AnimatedSelect></label>
            </div>
            <details className="gym-disclosure"><summary>More filters</summary><div className="grid gap-3 sm:grid-cols-2">
              <label className="gym-field">From<input type="date" value={from} max={to || undefined} onChange={event=>setFrom(event.target.value)}/></label>
              <label className="gym-field">To<input type="date" value={to} min={from || undefined} onChange={event=>setTo(event.target.value)}/></label>
              <label className="gym-field">Filter by title or exercise<input type="search" value={filter} onChange={event=>setFilter(event.target.value)}/></label>
              <label className="gym-filter-check"><input type="checkbox" checked={favoriteWorkouts} onChange={event=>setFavoriteWorkouts(event.target.checked)}/> Favorites only</label>
            </div></details>
            {historyDays.length ? <div className="gym-history-days">{historyDays.map(day=><details key={day.date} className="gym-history-day" open={expandedDays.includes(day.date)} onToggle={e=>{
              if(e.target!==e.currentTarget)return;
              const open=e.currentTarget.open;
              setExpandedDays(days=>open?[...new Set([...days,day.date])]:days.filter(d=>d!==day.date));
            }}>
              <summary><strong>{formatDate(day.date)}, {day.date.slice(0,4)}</strong><span>{day.rows.length} {day.rows.length===1?"workout":"workouts"}</span><span className="gym-history-tags">{[...day.parts].join(" · ") || "No tagged working sets"} · {[...new Set(day.rows.flatMap(row=>row.workout.exercises.map(ex=>ex.name)))].join(", ")}</span></summary>
              {expandedDays.includes(day.date) && <div><button type="button" className="gym-secondary my-2" onClick={()=>openDayDeletion(day.date)}>Delete day&apos;s workouts</button>{day.rows.map(row=>{
                if(day.rows.length===1)return <article key={row.workout.id} className="gym-history-workout">
                  <h3 className="gym-saved-workout-title">{row.workout.title}</h3>
                  <p className="gym-saved-workout-meta">{workoutDuration(row.workout)}{row.pending && " · "+syncLabel(row)}</p>
                  <FavoriteButton name={row.workout.title} pressed={favorites.workouts.includes(row.workout.id)} onToggle={()=>toggleFavorite("workouts",row.workout.id)}/>
                  {workoutDetails(row)}{workoutActions(row)}
                </article>;
                return <details key={row.workout.id} className="gym-history-workout" open={expandedWorkouts.includes(row.workout.id)} onToggle={e=>{
                if(e.target!==e.currentTarget)return;
                const open=e.currentTarget.open;
                setExpandedWorkouts(ids=>open?[...new Set([...ids,row.workout.id])]:ids.filter(id=>id!==row.workout.id));
              }}>
                <summary><strong className="gym-saved-workout-title">{row.workout.title}</strong>
                  <span className="gym-saved-workout-meta">{workoutDuration(row.workout)} · {row.workout.exercises.length} exercises{row.pending ? " · "+syncLabel(row) : ""}</span></summary>
                <div className="mt-2 flex gap-2 items-center"><FavoriteButton name={row.workout.title} pressed={favorites.workouts.includes(row.workout.id)} onToggle={()=>toggleFavorite("workouts",row.workout.id)}/><span className="text-sm text-zinc-400">{row.workout.exercises.length} exercises</span></div>
                {(expandedWorkouts.includes(row.workout.id)) && <>{workoutDetails(row)}{workoutActions(row)}</>}
              </details>;})}</div>}
            </details>)}</div> : <p className="gym-subtitle">{sessions.length ? "No workout days match these filters." : "Finished workouts appear here."}</p>}
          </section>
          <GymAttendance visits={attendance.visits} workouts={sessions.map(row=>row.workout)} onMark={attendance.mark}/>
        </> : <section className="gym-card min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap"><h2>{tab==="Today" ? "Workouts for "+formatDate(pickedDate) : "Workout history"}</h2>
            <label className="gym-filter-check"><input type="checkbox" checked={favoriteWorkouts} onChange={event=>setFavoriteWorkouts(event.target.checked)}/> Favorites only</label></div>
          {tableRows.length ? <table className="gym-workout-table" aria-label={tab==="Today" ? "Workouts for selected date" : "Workout history"}>
            <thead><tr><th scope="col">Workout</th><th scope="col" className="gym-table-wide">Date</th><th scope="col" className="gym-table-wide">Time</th><th scope="col" className="gym-table-wide">Exercises</th><th scope="col" className="gym-table-wide">Work sets</th><th scope="col"><span className="sr-only">Favorite</span></th></tr></thead>
            <tbody>{tableRows.map(row=>{
              const {workout}=row;
              const sets=workout.exercises.reduce((count,exercise)=>count+exercise.sets.filter(set=>!set.warmup && !set.drop).length,0);
              return <tr key={workout.id}>
                <td><details><summary><strong className="gym-saved-workout-title">{workout.title}</strong><span className="gym-table-compact">{formatDate(workout.date)} · {workoutDuration(workout)} · {workout.exercises.length} exercises · {sets} work sets</span>{row.pending && <small className="block">{syncLabel(row)}</small>}</summary>{workoutDetails(row)}{workoutActions(row)}</details></td>
                <td className="gym-table-wide">{formatDate(workout.date)}</td><td className="gym-table-wide">{workoutDuration(workout)}</td><td className="gym-table-wide">{workout.exercises.length}</td><td className="gym-table-wide">{sets}</td>
                <td><FavoriteButton name={workout.title} pressed={favorites.workouts.includes(workout.id)} onToggle={()=>toggleFavorite("workouts",workout.id)}/></td>
              </tr>;
            })}</tbody>
          </table> : <p className="gym-subtitle">{favoriteWorkouts ? "No favorite workouts match this view." : tab==="Today" ? "No workouts logged for this day." : sessions.length ? "No workouts match your filters." : "Finished workouts appear here."}</p>}
        </section>}
      </>}
    </>}
    {deleteDay&&<TrainingSheet title={"Delete records for "+new Date(deleteDay.date+"T12:00:00").toLocaleDateString(undefined,{dateStyle:"full"})} onClose={()=>setDeleteDay(null)} actions={<button className="gym-secondary" disabled={busy||!deleteDay.selected.length} onClick={()=>void confirmDayDeletion()}>Permanently delete selected records</button>}>
      <div className="space-y-3 p-3"><p className="gym-subtitle">Select workouts to remove from history and training totals. This includes workouts hidden by your filters.</p>
        {deleteDay.rows.map(row=><label className="gym-filter-check" key={row.workout.id}><input type="checkbox" checked={deleteDay.selected.includes(row.workout.id)} onChange={e=>setDeleteDay(current=>current&&({...current,selected:e.target.checked?[...current.selected,row.workout.id]:current.selected.filter(id=>id!==row.workout.id)}))}/>{row.workout.title} · {row.workout.exercises.length} exercises · {workoutDuration(row.workout)}</label>)}
        <p className="gym-subtitle">Saved routines and other dates remain available.</p>
      </div>
    </TrainingSheet>}
  </div>;
}

// Clock ticks rerender the displayed value without traversing workout history.
function WorkoutClock({timer,children}:{timer?:Timer;children:(ms:number)=>ReactNode}) {
  const [now,setNow]=useState(Date.now);
  const runningSince=timer?.runningSince;
  useEffect(()=>{
    if(runningSince==null)return;
    setNow(Date.now());
    let interval:number|undefined;
    const refresh=()=>{
      window.clearInterval(interval);
      if(document.hidden)return;
      setNow(Date.now());
      interval=window.setInterval(()=>setNow(Date.now()),1000);
    };
    refresh();
    document.addEventListener("visibilitychange",refresh);
    return ()=>{window.clearInterval(interval);document.removeEventListener("visibilitychange",refresh);};
  },[runningSince]);
  return children(timer?elapsed(timer,now):0);
}

function ExerciseHeading({exercise,showProgress=false}:{exercise:WorkoutExercise;showProgress?:boolean}){
  const part=exerciseBodyPart(exercise);
  return <header className="gym-exercise-heading">
    <h3>{exercise.name}</h3>
    <p>{part && `${part} · `}{showProgress && exercise.sets.some(set=>!set.done)
      ? `Set ${exercise.sets.findIndex(set=>!set.done)+1} of ${exercise.sets.length}`
      : `${exercise.sets.length} ${exercise.sets.length===1?"set":"sets"}`}</p>
  </header>;
}

function SetBars({exercise,unit,showTiming=false,roundLabel}:{
  exercise:WorkoutExercise;unit:"kg"|"lb";showTiming?:boolean;roundLabel?:(id:string)=>string;
}){
  const weighted=tracksWeight(exercise.mode), timed=tracksTime(exercise.mode);
  const metric=(set:WorkoutSet)=>weighted?set.loadKg:timed?set.seconds:set.reps;
  const max=Math.max(1,...exercise.sets.map(set=>metric(set)??0));
  const {rests}=exerciseTimes(exercise);
  const list=useRef<HTMLUListElement>(null);
  const seen=useInView(list,{once:true});
  return <ul ref={list} className="gym-set-bars" data-seen={seen} aria-label={exercise.name+" sets"}>
    {exercise.sets.map((set,index)=>{
      const measurement=timed?set.seconds:set.reps;
      const amount=measurement==null?"Unknown":measurement+(timed?" s":" reps");
      const load=set.loadKg===null?null:Number((unit==="kg"?set.loadKg:set.loadKg/.45359237).toFixed(2));
      const measured=metric(set);
      const startsDrop=!!set.dropGroup && !set.drop && exercise.sets.some(row=>row.drop && row.dropGroup===set.dropGroup);
      const setTime=set.startMs!==undefined && set.endMs!==undefined?formatTime(set.endMs-set.startMs):null;
      return <li key={set.id} className="gym-set-bar-row" data-drop={set.drop || undefined}>
        {(set.warmup || startsDrop || (set.round && !set.drop)) && <div className="gym-set-bar-note">
          {set.warmup && <span className="gym-set-badge">Warm-up</span>}
          {startsDrop && <span className="gym-set-badge">Drop set</span>}
          {set.round && !set.drop && <span className="gym-set-badge">{roundLabel?.(set.round)??"Superset"}</span>}
        </div>}
        <span>{setLabel(exercise,set,index)}</span>
        <div aria-hidden="true" className="gym-set-track"><i style={{width:(measured??0)/max*100+"%"}}/></div>
        <span className="gym-set-value">{weighted && load!==null?load+" "+unit+" × ":""}{amount}</span>
        {((showTiming && setTime) || rests.has(set.id)) && <details className="gym-set-bar-note gym-set-timing">
          <summary>Set timing</summary>
          <span>{[showTiming && setTime ? "Set time "+setTime : null,
            rests.has(set.id) ? "Rest before "+formatTime(rests.get(set.id)!) : null].filter(Boolean).join(" · ")}</span>
        </details>}
      </li>;
    })}
  </ul>;
}

function PreviousTable({history,unit}:{history:PreviousExerciseSession;unit:"kg"|"lb"}) {
  const working=history.exercises.flatMap(ex=>ex.sets.filter(set=>!set.warmup));
  return <div className="space-y-3"><p className="text-sm">{working.filter(s=>!s.drop).length} working sets · {working.reduce((n,set)=>n+(set.reps??0),0)} working reps</p>
    {history.exercises.map(ex=><section key={ex.id} className="gym-exercise-panel"><ExerciseHeading exercise={ex}/><SetBars exercise={ex} unit={unit} showTiming/></section>)}</div>;
}

function PreviousSets({history,started,unit,onPreview}:{history?:PreviousExerciseSession;started:boolean;unit:"kg"|"lb";onPreview:()=>void}) {
  const [hidden,setHidden]=useState(false);
  if(!history) return <p className="gym-subtitle">No previous session yet.</p>;
  return <div className="space-y-2"><button className="gym-secondary" onClick={onPreview}>Show previous sets</button>
    {started && !hidden && <details open className="gym-disclosure" onToggle={event=>{if(!event.currentTarget.open)setHidden(true);}}>
      <summary>Last time · {formatDate(history.date)}</summary><PreviousTable history={history} unit={unit}/></details>}</div>;
}

function ExerciseNameEditor({exercise,onApply}:{
  exercise:WorkoutExercise;
  onApply:(name:string,bodyPart:WorkoutExercise["bodyPart"])=>void;
}) {
  const [query,setQuery]=useState<string|null>(null);
  if (query===null) return <button type="button" className="gym-secondary" onClick={()=>setQuery("")}>Change exercise</button>;
  const match=exerciseCatalog.find(entry=>exerciseNameKey(entry.name)===exerciseNameKey(query));
  const name=match?.name ?? query.trim();
  return <div className="space-y-2">
    <label className="gym-field" htmlFor={`replace-${exercise.id}`}>Replace {exercise.name}
      <AnimatedSelect id={`replace-${exercise.id}`} label={`Replacement for ${exercise.name}`} editable
        maxLength={100} value={query} onValueChange={setQuery} searchRank={exerciseSearchRank}
        emptyMessage="Apply this name to use a custom exercise.">
        {exerciseCatalog.map(entry=><option key={entry.name} value={entry.name}>{entry.name}</option>)}
      </AnimatedSelect>
    </label>
    <p className="gym-subtitle">Your logged sets and tracking format carry over.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="gym-primary" disabled={!name || name===exercise.name}
        onClick={()=>{onApply(name,exerciseBodyPart({name}) ?? exercise.bodyPart);setQuery(null);}}>Apply change</button>
      <button type="button" className="gym-secondary" onClick={()=>setQuery(null)}>Cancel</button>
    </div>
  </div>;
}

function TimingSummary({exercise,times:t}:{exercise:WorkoutExercise;times:ReturnType<typeof exerciseTimes>}) {
  if (!exercise.sets.some(set=>set.endMs!==undefined)) return null;

  return <p className="text-sm">{t.partial && "Partial · "}Including warm-ups {formatTime(t.full)} · Regular sets with rest {formatTime(t.lifting+t.rest)} · Lifting {formatTime(t.lifting)} · Regular rest {formatTime(t.rest)}</p>;
}
