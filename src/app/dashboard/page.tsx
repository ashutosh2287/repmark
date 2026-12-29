"use client";

import Link from "next/link";
import { useAccountProfile } from "@/components/AccountProfile";
import { AttendanceSyncStatus, useAttendance } from "@/components/AttendanceProvider";
import InstallRepmark from "@/components/InstallRepmark";
import { AnimatedNumber } from "@/components/MotionEffects";
import { useSession } from "@supabase/auth-helpers-react";
import { useEffect, useState } from "react";
import TrainingOverview,{type CameraRecord} from "@/components/TrainingOverview";
import { trainingTotals } from "@/lib/training-totals";
import { localDate,type Workout } from "@/lib/workout-log";
import { fetchWorkoutHistory,mergeWorkoutHistory,workoutStorage,updateWorkoutStorage, type WorkoutLogState } from "@/lib/workout-storage";

export default function DashboardPage() {
  const session=useSession();
  return session ? <Dashboard key={session.user.id} userId={session.user.id} token={session.access_token} displayName={session.user.user_metadata?.full_name}/> : null;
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
  const [workouts,setWorkouts]=useState<Workout[]>([]);
  const [workoutLoading,setWorkoutLoading]=useState(true);
  const [workoutError,setWorkoutError]=useState("");
  const [hasDraft,setHasDraft]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const stored=await workoutStorage<WorkoutLogState|undefined>(userId,"get").catch(()=>undefined);
      if(controller.signal.aborted)return;
      const local=stored?.entries??[];
      setHasDraft(!!stored?.draft);
      const completed=(rows:typeof local)=>rows.filter(r=>r.pending!=="delete"&&r.workout.kind==="session").map(r=>r.workout);
      if(stored){setWorkouts(completed(local));setWorkoutLoading(false);}
      try {
        const remote=await fetchWorkoutHistory(token,controller.signal);
        if(!controller.signal.aborted){setWorkouts(completed(mergeWorkoutHistory(remote,local)));setWorkoutError("");}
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
      setHasDraft(false);
    } catch { setWorkoutError("Could not discard the workout. Please try again."); }
  }

  const totalReps=trainingTotals(workouts).total.reps;
  const todayCount=workouts.filter(w=>w.date===today).length;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const value = trainingTotals(workouts.filter(w=>w.date===localDate(date))).total.reps;
    return { label: date.toLocaleDateString(undefined, { weekday: "short" }), value };
  });
  const maxReps = Math.max(1, ...days.map(day => day.value));
  const name = (profile?.full_name || displayName)?.split(" ")[0] || "Athlete";
  const nextMilestone = [10, 50, 100, 200, 500, 1000].find(value => value > totalReps) || Math.ceil((totalReps + 1) / 1000) * 1000;

  return (
    <div className="space-y-6">
      <div><div className="text-xs font-semibold text-zinc-400 mb-2">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div><h1 className="gym-title">Welcome back, {name}.</h1><p className="gym-subtitle">Here&apos;s your training progress.</p></div>
      <section className="gym-card gym-attendance-check-in" aria-label="Today's gym attendance">
        <div><h2>Gym attendance today</h2><p className="gym-subtitle" role="status">{visitedToday ? "Visit recorded" : "No visit recorded today"}</p></div>
        <button type="button" className={visitedToday?"gym-secondary":"gym-primary"} onClick={()=>mark(today,!visitedToday)}>{visitedToday?"Clear today's visit":"Mark today's visit"}</button>
        <AttendanceSyncStatus/>
      </section>
      {(workoutError||error) && <div role="status" className="gym-card flex flex-wrap items-center gap-2">{[workoutError,error].filter(Boolean).join(" ")} <button className="gym-secondary" onClick={()=>setRefresh(v=>v+1)}>Retry</button></div>}
      <TrainingOverview workouts={workouts} camera={history} loading={workoutLoading} cameraLoading={loading} cameraError={!!error}/>
      <section className="gym-card gym-hero"><div className="max-w-md"><h2 className="!text-3xl">Ready for your next workout?</h2><p className="text-zinc-300 mt-2 mb-5">Log sets, reps, weight and time in your daily workout history.</p><div className="flex flex-wrap gap-2"><Link className="gym-primary" href="/workouts">{hasDraft ? "Resume workout →" : "Log workout →"}</Link>{hasDraft && <button className="gym-secondary" onClick={discardWorkout}>Discard workout</button>}<Link className="gym-secondary" href="/form-coach">Open Form Trainer</Link></div><InstallRepmark/>{!!todayCount && <p className="mt-3 text-sm text-zinc-400">{todayCount} {todayCount===1?"workout":"workouts"} logged today</p>}</div></section>
      <div className="gym-dashboard-layout grid lg:grid-cols-[1.6fr_1fr] gap-4">
        <section className="gym-card"><h2>Weekly activity</h2><p className="gym-subtitle">Reps recorded over the last 7 days</p><div className="h-48 flex items-end gap-3 mt-6 border-b border-zinc-700 pb-2">{days.map((day,index) => <div key={index} className="gym-chart-column flex-1 h-full flex flex-col justify-end items-center gap-2 min-w-0"><span className="text-xs text-zinc-300"><AnimatedNumber value={day.value} /></span><div className="gym-chart-bar w-full max-w-12 rounded-t-md bg-orange-500" title={day.label + ": " + day.value + " reps"} style={{height: Math.max(3, day.value/maxReps*75)+"%"}}/><span className="text-xs text-zinc-400">{day.label}</span></div>)}</div></section>
        <section className="gym-card"><h2>Next milestone</h2><p className="gym-subtitle">Keep building consistency</p><div className="gym-metric mt-6"><AnimatedNumber value={totalReps}/><span className="text-xl text-zinc-500"> / {nextMilestone}</span></div><p className="text-sm text-zinc-400 mt-1">Reps completed</p><div className="h-2 bg-zinc-800 rounded-full overflow-hidden mt-5"><div className="gym-progress-fill h-full bg-orange-500 rounded-full" style={{width: Math.min(100,totalReps/nextMilestone*100)+"%"}}/></div><p className="text-sm text-zinc-400 mt-3">{Math.max(0,nextMilestone-totalReps)} reps to go</p></section>
      </div>
      <div className="grid sm:grid-cols-2 gap-4"><Link href="/nutrition" className="gym-card hover:border-orange-500/60"><h2>Plan your nutrition →</h2><p className="gym-subtitle">Calculate your targets and build a meal plan.</p></Link><Link href="/coach" className="gym-card hover:border-orange-500/60"><h2>Ask your AI Coach →</h2><p className="gym-subtitle">Get a workout plan tailored to your goals.</p></Link></div>
    </div>
  );
}


