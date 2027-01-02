"use client";

import HoldVisit from "@/components/HoldVisit";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { elapsed, formatTime } from "@/lib/workout-timing";
import { workoutStorageChanged } from "@/lib/use-workout-presence";
import { useAccountProfile } from "@/components/AccountProfile";
import { AttendanceSyncStatus, useAttendance } from "@/components/AttendanceProvider";
import InstallRepmark from "@/components/InstallRepmark";
import ActivityOverview from "@/components/ActivityOverview";
import { AnimatedNumber } from "@/components/MotionEffects";
import { useSession } from "@supabase/auth-helpers-react";
import { useEffect, useMemo, useState } from "react";
import TrainingOverview,{type CameraRecord} from "@/components/TrainingOverview";
import { combineTrainingSummaries,summarizeTrainingSession,type TrainingSummary } from "@/lib/training-totals";
import { sameValue } from "@/lib/workout-merge";
import { localDate } from "@/lib/workout-log";
import { workoutStorage,updateWorkoutStorage,newTimedWorkout,type WorkoutDraft, type LocalWorkout, type WorkoutLogState } from "@/lib/workout-storage";

export default function DashboardPage() {
  const session=useSession();
  return session ? <Dashboard key={session.user.id} userId={session.user.id} token={session.access_token} displayName={session.user.user_metadata?.full_name}/> : null;
}

function DraftTime({timer}:{timer:NonNullable<WorkoutDraft["timer"]>}) {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    if(timer.runningSince===null)return;
    const id=window.setInterval(()=>{if(!document.hidden)setNow(Date.now());},1000);
    return ()=>window.clearInterval(id);
  },[timer.runningSince]);
  return <>{formatTime(elapsed(timer,now))}</>;
}

function Dashboard({userId,token,displayName}:{userId:string;token:string;displayName?:string}) {
  const {profile}=useAccountProfile();
  const {visits,mark} = useAttendance();
  const today = localDate();
  const visitedToday = visits.has(today);
  const [history, setHistory] = useState<CameraRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [workouts,setWorkouts]=useState<TrainingSummary[]>([]);
  const [workoutLoading,setWorkoutLoading]=useState(true);
  const [workoutError,setWorkoutError]=useState("");
  const router=useRouter();
  const [draft,setDraft]=useState<WorkoutDraft | null>(null);
  const [opening,setOpening]=useState(false);
  useEffect(()=>{
    let active=true;
    const refreshDraft=()=>void workoutStorage<WorkoutLogState|undefined>(userId,"get")
      .then(state=>{if(active)setDraft(state?.draft??null);}).catch(()=>{});
    const bus=typeof BroadcastChannel!=="undefined"?new BroadcastChannel("repmark-workout:"+userId):null;
    if(bus)bus.onmessage=refreshDraft;
    window.addEventListener(workoutStorageChanged,refreshDraft);
    window.addEventListener("focus",refreshDraft);
    return ()=>{active=false;bus?.close();window.removeEventListener(workoutStorageChanged,refreshDraft);window.removeEventListener("focus",refreshDraft);};
  },[userId]);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const stored=await workoutStorage<WorkoutLogState|undefined>(userId,"get").catch(()=>undefined);
      if(controller.signal.aborted)return;
      const local:LocalWorkout[]=stored?.entries??[];
      setDraft(stored?.draft??null);
      const completed=(rows:typeof local)=>rows.filter(r=>r.pending!=="delete"&&r.workout.kind==="session").map(r=>summarizeTrainingSession(r.workout));
      if(stored){setWorkouts(completed(local));setWorkoutLoading(false);}
      try {
        const remote=new Map<string,TrainingSummary>();
        for(let page=0;;page++){
          const response=await fetch("/api/workouts?view=training&page="+page,{headers:{Authorization:"Bearer "+token},
            cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
          if(!response.ok)throw Error("Training summary unavailable.");
          const {items,more}=await response.json() as {items:TrainingSummary[];more:boolean};
          for(const item of items)remote.set(item.id,item);
          if(!more)break;
        }
        const latest=await workoutStorage<WorkoutLogState|undefined>(userId,"get").catch(()=>stored);
        const before=new Map<string,LocalWorkout>(local.map(row=>[row.workout.id,row]));
        const after=new Map<string,LocalWorkout>((latest?.entries??[]).map(row=>[row.workout.id,row]));
        for(const [id,row] of after){
          if(row.pending==="delete")remote.delete(id);
          else if(row.workout.kind==="session" && (row.pending==="save" || !sameValue(before.get(id),row)))
            remote.set(id,summarizeTrainingSession(row.workout));
        }
        for(const [id,row] of before)if(row.pending==="delete" && !after.has(id))remote.delete(id);
        if(!controller.signal.aborted){
          setWorkouts([...remote.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id)));
          setWorkoutError("");
        }
      }catch{if(!controller.signal.aborted)setWorkoutError(stored?"Showing workouts saved on this device.":"Workout history is unavailable.");}
      finally{if(!controller.signal.aborted)setWorkoutLoading(false);}
    }
    void load();
    return ()=>controller.abort();
  },[userId,token,refresh]);

  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      setLoading(true);setError("");
      try{
        const records:CameraRecord[]=[];
        for(let page=0;;page++){
          const res=await fetch("/api/exercise-history?page="+page,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:controller.signal});
          if(!res.ok)throw new Error();
          const items:CameraRecord[]=await res.json();
          records.push(...items);
          if(items.length<100)break;
        }
        if(!controller.signal.aborted)setHistory(records);
      }catch{if(!controller.signal.aborted)setError("Form Trainer history is unavailable.");}
      finally{if(!controller.signal.aborted)setLoading(false);}
    }
    void load();return ()=>controller.abort();
  },[token,refresh]);

  async function openWorkout() {
    if(opening)return;
    setOpening(true);
    try {
      const state=await updateWorkoutStorage(userId,latest=>{
        const current=latest.draft;
        const resume=current && current.workout.id===draft?.workout.id && (current.shelved || current.timer?.runningSince===null);
        return {...latest,generation:latest.generation??crypto.randomUUID(),draft:current
          ? (resume ? {...current,shelved:false,autoPaused:undefined,timer:current.timer && {...current.timer,runningSince:current.timer.runningSince??Date.now()}} : current)
          : newTimedWorkout()};
      });
      try{sessionStorage.setItem("repmark-open-exercise:"+userId,state.draft!.workout.id);}catch{}
      window.dispatchEvent(new Event(workoutStorageChanged));
      if(typeof BroadcastChannel!=="undefined"){const bus=new BroadcastChannel("repmark-workout:"+userId);bus.postMessage("changed");bus.close();}
      router.push("/workouts");
    }catch{setWorkoutError("Could not open your workout on this device. Open Workout Log to retry.");}
    finally{setOpening(false);}
  }

  async function discardWorkout() {
    if(!userId)return;
    try {
      const before=await workoutStorage<WorkoutLogState|undefined>(userId,"get");
      if(!before?.draft || !window.confirm("Discard the unfinished workout on this device?"))return;
      await updateWorkoutStorage(userId,state=>{
        if(JSON.stringify(state.draft)!==JSON.stringify(before.draft))throw new Error("Workout changed.");
        return {...state,draft:null};
      });
      if(typeof BroadcastChannel!=="undefined"){const bus=new BroadcastChannel("repmark-workout:"+userId);bus.postMessage("changed");bus.close();}
      setDraft(null);
    } catch { setWorkoutError("Could not discard the workout. Please try again."); }
  }

  const daily=useMemo(()=>{
    const totals=new Map<string,{reps:number;sessions:number}>();
    for(const workout of workouts){
      const day=totals.get(workout.date)??{reps:0,sessions:0};
      const [sessions,,reps]=workout.total;
      day.reps+=reps;day.sessions+=sessions;totals.set(workout.date,day);
    }
    return totals;
  },[workouts]);
  const totalReps=useMemo(()=>combineTrainingSummaries(workouts).total.reps,[workouts]);
  const todayCount=daily.get(today)?.sessions??0;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const value = daily.get(localDate(date))?.reps??0;
    return { label: date.toLocaleDateString(undefined, { weekday: "short" }), value };
  });
  const maxReps = Math.max(1, ...days.map(day => day.value));
  const name = (profile?.full_name || displayName)?.split(" ")[0] || "Athlete";
  const nextMilestone = [10, 50, 100, 200, 500, 1000].find(value => value > totalReps) || Math.ceil((totalReps + 1) / 1000) * 1000;

  return (
    <div className="space-y-6">
      <div><div className="text-xs font-semibold text-zinc-400 mb-2">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div><h1 className="gym-title">Welcome back, {name}.</h1><p className="gym-subtitle">Here&apos;s your training progress.</p></div>
      <section className="gym-card gym-attendance-check-in" aria-label="Today's gym attendance">
        <div><h2>{draft?.workout.title || (todayCount ? "Today’s training" : "Gym attendance today")}</h2>
          <p className="gym-subtitle" role="status">{draft?.autoPaused ? "Paused while you were away" : draft?.shelved ? "Saved for later" : draft?.timer ? (draft.timer.runningSince===null?"Workout paused":"Workout in progress") : visitedToday ? "Visit recorded" : "No visit recorded today"}
          {draft?.timer && <> · <DraftTime timer={draft.timer}/></>}
          {!draft && todayCount>0 && <> · {formatTime(workouts.filter(w=>w.date===today).reduce((total,w)=>total+w.time,0))} · {workouts.filter(w=>w.date===today).reduce((total,w)=>total+w.total[1],0)} working sets</>}</p></div>
        {draft && <button className="gym-primary" onClick={openWorkout} disabled={opening}>{draft.shelved || draft.timer?.runningSince===null ? "Resume workout" : draft.timer ? "Continue workout" : "Continue editing"}</button>}
        {!draft && todayCount>0 && <Link href="/workouts" className="gym-primary">View today’s workout</Link>}
        {!visitedToday && <HoldVisit key={today} recorded={false} today onMark={()=>mark(today)}/>}
        {!draft && <button className={visitedToday && !todayCount?"gym-primary":"gym-secondary"} onClick={openWorkout} disabled={opening}>Start workout</button>}
        {draft && <details><summary>Workout options</summary><button className="gym-secondary" onClick={discardWorkout}>Discard workout</button></details>}
        <AttendanceSyncStatus/>
      </section>
      {(workoutError||error) && <div role="status" className="gym-card flex flex-wrap items-center gap-2">{[workoutError,error].filter(Boolean).join(" ")} <button className="gym-secondary" onClick={()=>setRefresh(v=>v+1)}>Retry</button></div>}
      <TrainingOverview workouts={workouts} camera={history} loading={workoutLoading} cameraLoading={loading} cameraError={!!error}/>
      <ActivityOverview userId={userId}/>
      <div className="flex flex-wrap gap-3"><Link className="gym-secondary" href="/form-coach">Open Form Trainer</Link><InstallRepmark/></div>
      <div className="gym-dashboard-layout grid lg:grid-cols-[1.6fr_1fr] gap-4">
        <section className="gym-card"><h2>Weekly activity</h2><p className="gym-subtitle">Reps recorded over the last 7 days</p><div className="h-48 flex items-end gap-3 mt-6 border-b border-zinc-700 pb-2">{days.map((day,index) => <div key={index} className="gym-chart-column flex-1 h-full flex flex-col justify-end items-center gap-2 min-w-0"><span className="text-xs text-zinc-300"><AnimatedNumber value={day.value} /></span><div className="gym-chart-bar w-full max-w-12 rounded-t-md bg-orange-500" title={day.label + ": " + day.value + " reps"} style={{height: Math.max(3, day.value/maxReps*75)+"%"}}/><span className="text-xs text-zinc-400">{day.label}</span></div>)}</div></section>
        <section className="gym-card"><h2>Next milestone</h2><p className="gym-subtitle">Keep building consistency</p><div className="gym-metric mt-6"><AnimatedNumber value={totalReps}/><span className="text-xl text-zinc-400"> / {nextMilestone}</span></div><p className="text-sm text-zinc-400 mt-1">Reps completed</p><div className="h-2 bg-zinc-800 rounded-full overflow-hidden mt-5"><div className="gym-progress-fill h-full bg-orange-500 rounded-full" style={{width: Math.min(100,totalReps/nextMilestone*100)+"%"}}/></div><p className="text-sm text-zinc-400 mt-3">{Math.max(0,nextMilestone-totalReps)} reps to go</p></section>
      </div>
      <div className="grid sm:grid-cols-2 gap-4"><Link href="/nutrition" className="gym-card hover:border-orange-500/60"><h2>Plan your nutrition →</h2><p className="gym-subtitle">Calculate your targets and build a meal plan.</p></Link><Link href="/coach" className="gym-card hover:border-orange-500/60"><h2>Ask your AI Coach →</h2><p className="gym-subtitle">Get a workout plan tailored to your goals.</p></Link></div>
    </div>
  );
}


