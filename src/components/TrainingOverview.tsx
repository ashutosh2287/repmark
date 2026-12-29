"use client";

import { useMemo,useState } from "react";
import TrainingSheet from "./TrainingSheet";
import { localDate } from "@/lib/workout-log";
import { periodPrefix,periods,trainingTime,combineTrainingSummaries,type Period,type TrainingSummary } from "@/lib/training-totals";

export type CameraRecord={id:string;exercise:string;reps:number;duration:number;timestamp:string};
const metrics=["Workout time","Working sets","Total reps","Logged workouts","Recorded sessions"] as const;
type Metric=typeof metrics[number];
export default function TrainingOverview({workouts,camera,loading,cameraLoading,cameraError}:{workouts:TrainingSummary[];camera:CameraRecord[];loading:boolean;cameraLoading:boolean;cameraError:boolean}){
  const [detail,setDetail]=useState<Metric|null>(null);
  const today=localDate();
  const [period,setPeriod]=useState<Period>("All time"),[month,setMonth]=useState(today.slice(0,7)),[year,setYear]=useState(today.slice(0,4));
  const lifetime=useMemo(()=>combineTrainingSummaries(workouts),[workouts]);
  const prefix=periodPrefix(period,today,month,year);
  const selected=useMemo(()=>workouts.filter(w=>w.date.startsWith(prefix)).sort((a,b)=>b.date.localeCompare(a.date)),[workouts,prefix]);
  const view=useMemo(()=>combineTrainingSummaries(selected),[selected]);
  const recordings=camera.filter(r=>localDate(new Date(r.timestamp)).startsWith(prefix));
  const years=Array.from(new Set([today.slice(0,4),...workouts.map(w=>w.date.slice(0,4)),...camera.map(r=>localDate(new Date(r.timestamp)).slice(0,4))])).sort().reverse();
  const values=(stats:typeof view,recordCount:number)=>[trainingTime(stats.time),stats.total.sets,stats.total.reps,stats.total.sessions,recordCount];
  const measure=detail==="Working sets"?"sets":detail==="Total reps"?"reps":"sessions";
  return <section aria-label="Training overview" className="space-y-3"><h2 className="text-xl font-bold">Training overview</h2>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{metrics.map((label,i)=>
      <button key={label} type="button" className={"gym-card text-left min-w-0 "+(i===0?"col-span-2":"")+(i>2?" col-span-2 lg:col-span-1":"")}
        onClick={()=>{setPeriod("All time");setDetail(label);}}>
        <span className="flex justify-between gap-2 text-sm">{label}<span aria-hidden="true">↗</span></span>
        <strong className="block my-2 text-2xl tabular-nums">{(i===4?cameraLoading||cameraError:loading)?"—":values(lifetime,camera.length)[i]}</strong>
        <small>{i===4?"Form Trainer":"Workout Log"} · All time</small>
      </button>)}</div>
    {detail && <TrainingSheet title={detail} onClose={()=>setDetail(null)}>
      <div className="flex flex-wrap gap-2 mb-4"><label>Period <select value={period} onChange={e=>setPeriod(e.target.value as Period)}>{periods.map(item=><option key={item}>{item}</option>)}</select></label>
        {period==="Choose month" && <input aria-label="Month" type="month" value={month} onChange={e=>setMonth(e.target.value)}/>}
        {period==="Choose year" && <select aria-label="Year" value={year} onChange={e=>setYear(e.target.value)}>{years.map(y=><option key={y}>{y}</option>)}</select>}</div>
      <p className="gym-metric mb-3">{(detail==="Recorded sessions"?cameraLoading||cameraError:loading)?"—":values(view,recordings.length)[metrics.indexOf(detail)]}</p>
      {detail==="Recorded sessions" ? <>{cameraError?<p>Camera history unavailable.</p>:<><p>{recordings.reduce((n,r)=>n+r.reps,0)} camera reps · {trainingTime(recordings.reduce((n,r)=>n+r.duration*1000,0))} active</p>
        {recordings.map(r=><p key={r.id} className="py-2 border-b border-zinc-500/30">{localDate(new Date(r.timestamp))} · {r.exercise} · {r.reps} reps · {trainingTime(r.duration*1000)}</p>)}</>}</>
      : !selected.length ? <p>{loading?"Loading workout history…":"No logged workouts in this period."}</p>
      : detail==="Workout time" ? <table className="training-table"><thead><tr><th>Date</th><th>Workout</th><th>Time</th></tr></thead><tbody>{selected.map(w=><tr key={w.id}><td>{w.date}</td><td>{w.title}</td><td>{w.time?trainingTime(w.time):"Unrecorded"}</td></tr>)}</tbody></table>
      : <><p className="text-sm">{view.total.warmups} warm-up sets · {trainingTime(view.total.seconds*1000)} in timed working sets</p>
        {(["Body part","Exercise"] as const).map(group=><table key={group} className="training-table mt-4"><thead><tr><th>{group}</th><th>Sessions</th><th>Sets</th><th>Reps</th></tr></thead>
          <tbody>{Array.from(group==="Body part"?view.parts:view.exercises).sort((a,b)=>b[1][measure]-a[1][measure]).map(([k,v])=><tr key={k}><td>{group==="Exercise"?view.names.get(k):k}</td><td>{v.sessions}</td><td>{v.sets}</td><td>{v.reps}</td></tr>)}</tbody></table>)}
        {detail==="Logged workouts" && <ul className="mt-4">{selected.map(w=><li className="py-1" key={w.id}>{w.date} · {w.title}</li>)}</ul>}</>}
    </TrainingSheet>}
  </section>;
}
