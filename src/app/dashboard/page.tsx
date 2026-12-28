"use client";

import Link from "next/link";
import { useAccountProfile } from "@/components/AccountProfile";
import { AttendanceSyncStatus, useAttendance } from "@/components/AttendanceProvider";
import InstallRepmark from "@/components/InstallRepmark";
import { AnimatedNumber, LoadingDots } from "@/components/MotionEffects";
import { useSession } from "@supabase/auth-helpers-react";
import { useEffect, useState } from "react";
import { localDate } from "@/lib/workout-log";
import { workoutStorage, type WorkoutLogState } from "@/lib/workout-storage";

type ExerciseRecord = { id: string; exercise: string; reps: number; duration: number; timestamp: string };

const exerciseNames: Record<string, string> = {
  squat: "Squat", pushup: "Push-up", deadlift: "Deadlift", benchpress: "Bench press", overheadpress: "Overhead press", bentoverrow: "Bent-over row",
};

export default function DashboardPage() {
  const session = useSession();
  const {profile}=useAccountProfile();
  const {visits,mark} = useAttendance();
  const today = localDate();
  const visitedToday = visits.has(today);
  const [history, setHistory] = useState<ExerciseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const token = session?.access_token;
  const userId = session?.user.id;
  const [logSummary,setLogSummary] = useState<{draft:boolean;today:number} | null>(null);
  useEffect(()=>{
    if (!userId) return;
    let active = true;
    workoutStorage<WorkoutLogState | undefined>(userId,"get").then(state=>{
      if (active) setLogSummary({draft:!!state?.draft, today:state?.entries.filter(row=>
        row.workout.kind==="session" && row.workout.date===localDate() && row.pending!=="delete").length ?? 0});
    }).catch(()=>{});
    return ()=>{active=false;};
  },[userId]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch("/api/exercise-history", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Unable to load workout history.");
        return response.json();
      })
      .then(setHistory)
      .catch(error => { if (error.name !== "AbortError") setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, refresh]);

  async function discardWorkout() {
    if (!userId || !window.confirm("Discard the unfinished workout on this device?")) return;
    try {
      await workoutStorage(userId,"discardDraft");
      setLogSummary(summary=>summary && {...summary,draft:false});
    } catch { setError("Could not discard the workout. Please try again."); }
  }

  const totalReps = history.reduce((sum, item) => sum + item.reps, 0);
  const totalMinutes = Math.round(history.reduce((sum, item) => sum + item.duration, 0) / 60);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const value = history.filter(record => new Date(record.timestamp).toDateString() === date.toDateString()).reduce((sum, record) => sum + record.reps, 0);
    return { label: date.toLocaleDateString(undefined, { weekday: "short" }), value };
  });
  const maxReps = Math.max(1, ...days.map(day => day.value));
  const name = (profile?.full_name || session?.user.user_metadata?.full_name)?.split(" ")[0] || "Athlete";
  const nextMilestone = [10, 50, 100, 200, 500, 1000].find(value => value > totalReps) || Math.ceil((totalReps + 1) / 1000) * 1000;

  return (
    <div className="space-y-6">
      <div><div className="text-xs font-semibold text-zinc-400 mb-2">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div><h1 className="gym-title">Welcome back, {name}.</h1><p className="gym-subtitle">Here&apos;s your training progress.</p></div>
      <section className="gym-card gym-attendance-check-in" aria-label="Today's gym attendance">
        <div><h2>Gym attendance today</h2><p className="gym-subtitle" role="status">{visitedToday ? "Visit recorded" : "No visit recorded today"}</p></div>
        <button type="button" className={visitedToday?"gym-secondary":"gym-primary"} onClick={()=>mark(today,!visitedToday)}>{visitedToday?"Clear today's visit":"Mark today's visit"}</button>
        <AttendanceSyncStatus/>
      </section>
      <section className="gym-card gym-hero"><div className="max-w-md"><h2 className="!text-3xl">Ready for your next workout?</h2><p className="text-zinc-300 mt-2 mb-5">Log sets, reps, weight and time in your daily workout history.</p><div className="flex flex-wrap gap-2"><Link className="gym-primary" href="/workouts">{logSummary?.draft ? "Resume workout →" : "Log workout →"}</Link>{logSummary?.draft && <button className="gym-secondary" onClick={discardWorkout}>Discard workout</button>}<Link className="gym-secondary" href="/form-coach">Open Form Trainer</Link></div><InstallRepmark/>{!!logSummary?.today && <p className="mt-3 text-sm text-zinc-400">{logSummary.today} {logSummary.today===1?"workout":"workouts"} logged today on this device</p>}</div></section>
      {error && <div role="alert" className="gym-error flex justify-between items-center gap-3">{error}<button className="gym-secondary" onClick={() => setRefresh(value => value + 1)}>Retry</button></div>}
      <section className="gym-dashboard-stats grid grid-cols-3 gap-2 sm:gap-3">
        {[["Recorded sessions", history.length, "Sessions saved"], ["Total reps", totalReps, "Reps recorded"], ["Active minutes", totalMinutes, "Minutes trained"]].map(([label, value, detail]) => <div key={label} className="gym-card"><p className="text-sm text-zinc-400">{label}</p><p className="gym-metric mt-3">{loading ? <span className="text-zinc-500"><LoadingDots label="Loading statistic" /></span> : <AnimatedNumber value={Number(value)} />}</p><p className="text-xs mt-2 text-zinc-500">{detail}</p></div>)}
      </section>
      <div className="gym-dashboard-layout grid lg:grid-cols-[1.6fr_1fr] gap-4">
        <section className="gym-card"><h2>Weekly activity</h2><p className="gym-subtitle">Reps recorded over the last 7 days</p><div className="h-48 flex items-end gap-3 mt-6 border-b border-zinc-700 pb-2">{days.map((day,index) => <div key={index} className="gym-chart-column flex-1 h-full flex flex-col justify-end items-center gap-2 min-w-0"><span className="text-xs text-zinc-300"><AnimatedNumber value={day.value} /></span><div className="gym-chart-bar w-full max-w-12 rounded-t-md bg-orange-500" title={day.label + ": " + day.value + " reps"} style={{height: Math.max(3, day.value/maxReps*75)+"%"}}/><span className="text-xs text-zinc-400">{day.label}</span></div>)}</div></section>
        <section className="gym-card"><h2>Next milestone</h2><p className="gym-subtitle">Keep building consistency</p><div className="gym-metric mt-6"><AnimatedNumber value={totalReps}/><span className="text-xl text-zinc-500"> / {nextMilestone}</span></div><p className="text-sm text-zinc-400 mt-1">Reps completed</p><div className="h-2 bg-zinc-800 rounded-full overflow-hidden mt-5"><div className="gym-progress-fill h-full bg-orange-500 rounded-full" style={{width: Math.min(100,totalReps/nextMilestone*100)+"%"}}/></div><p className="text-sm text-zinc-400 mt-3">{Math.max(0,nextMilestone-totalReps)} reps to go</p></section>
      </div>
      <div className="grid sm:grid-cols-2 gap-4"><Link href="/nutrition" className="gym-card hover:border-orange-500/60"><h2>Plan your nutrition →</h2><p className="gym-subtitle">Calculate your targets and build a meal plan.</p></Link><Link href="/coach" className="gym-card hover:border-orange-500/60"><h2>Ask your AI Coach →</h2><p className="gym-subtitle">Get a workout plan tailored to your goals.</p></Link></div>
      <section className="gym-card"><h2>Recent Form Trainer sessions</h2><div className="mt-4 divide-y divide-zinc-800">{loading ? <p className="text-zinc-400">Loading history…</p> : history.length === 0 ? <p className="text-zinc-400 py-4">Your saved workouts will appear here.</p> : history.slice(0, 8).map(record => <div key={record.id} className="grid grid-cols-[1fr_auto_auto] gap-4 py-3 items-center text-sm"><div><p className="font-semibold">{exerciseNames[record.exercise] || record.exercise}</p><p className="text-xs text-zinc-500">{new Date(record.timestamp).toLocaleDateString()}</p></div><span>{record.reps} reps</span><span className="text-zinc-400">{Math.floor(record.duration / 60)}m {record.duration % 60}s</span></div>)}</div></section>
    </div>
  );
}


