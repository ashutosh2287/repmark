"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { localDate, type Workout } from "@/lib/workout-log";

const dateLabel = (day:string) => new Date(day+"T12:00:00").toLocaleDateString(undefined,{dateStyle:"full"});
const weekdays = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const mondayOffset = (day:Date) => (day.getDay()+6)%7;

export default function GymAttendance({visits,workouts,onMark,compact=false}: {
  visits: Set<string>; workouts?: Workout[]; onMark: (date:string,visited:boolean)=>void; compact?: boolean;
}) {
  const titleId=useId();
  const today = localDate();
  const [selected,setSelected] = useState(today);
  const [month,setMonth] = useState(()=>new Date(today+"T12:00:00"));
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const first = new Date(year,monthIndex,1,12);
  const last = new Date(year,monthIndex+1,0,12);
  const monthDays = Array.from({length:last.getDate()},(_,index)=>localDate(new Date(year,monthIndex,index+1,12)));
  const monthlyVisits = monthDays.filter(day=>visits.has(day)).length;
  const weekEnd = last.getDate()+(6-mondayOffset(last));
  const heatmap = Array.from({length:26*7},(_,index)=>localDate(new Date(year,monthIndex,weekEnd-(26*7-1)+index,12)));
  const selectedWorkouts = workouts?.filter(workout=>workout.date===selected);

  function changeMonth(amount:number) {
    const next = new Date(year,monthIndex+amount,1,12);
    setMonth(next);
    setSelected(localDate(next));
  }

  function move(event:KeyboardEvent<HTMLButtonElement>, day:string, weekly:boolean) {
    const increment = weekly ? {ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1} : {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
    const delta = increment[event.key as keyof typeof increment];
    if (!delta) return;
    event.preventDefault();
    const neighbor = new Date(day+"T12:00:00");
    neighbor.setDate(neighbor.getDate()+delta);
    const key = localDate(neighbor);
    const button = event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-date="${key}"]`);
    if (button && !button.disabled) { setSelected(key); button.focus(); }
  }

  function square(day:string,weekly=false) {
    const visited = visits.has(day);
    const active = day===selected;
    const focusDate = weekly || monthDays.includes(selected) ? selected : monthDays[0];
    return <button type="button" key={day} data-date={day} className="gym-attendance-square" data-visited={visited}
      title={`${dateLabel(day)} · ${visited ? "Gym visit" : "No visit recorded"}`} aria-label={`${dateLabel(day)} · ${visited ? "Gym visit" : "No visit recorded"}`}
      aria-pressed={active} tabIndex={day===focusDate?0:-1} disabled={day>today} onKeyDown={event=>move(event,day,weekly)} onClick={()=>setSelected(day)}>
      <span aria-hidden="true">{!weekly && Number(day.slice(-2))}</span>
    </button>;
  }

  return <section className={`gym-card gym-attendance-space${compact?" gym-attendance-compact":""}`} aria-labelledby={titleId}>
    <div className="flex items-center justify-between gap-2 flex-wrap"><h2 id={titleId}>Gym attendance</h2><span className="text-sm text-zinc-400">{monthlyVisits} {monthlyVisits===1?"visit":"visits"} in {first.toLocaleDateString(undefined,{month:"long"})}</span></div>
    <div className="gym-attendance-controls">
      <button type="button" aria-label="Previous month" className="gym-secondary" onClick={()=>changeMonth(-1)}>‹</button>
      <h3 aria-live="polite">{first.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</h3>
      <button type="button" aria-label="Next month" className="gym-secondary" disabled={localDate(last)>=today} onClick={()=>changeMonth(1)}>›</button>
    </div>
    <div className="gym-attendance-month" role="group" aria-label="Month of gym visits">
      {weekdays.map(day=><span className="gym-attendance-weekday" aria-hidden="true" key={day}>{day}</span>)}
      {Array.from({length:mondayOffset(first)},(_,index)=><span key={index} aria-hidden="true"/>)}
      {monthDays.map(day=>square(day))}
    </div>
    {!compact && <div className="gym-attendance-desktop"><p className="text-xs text-zinc-400 mb-2">26 weeks ending in {last.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</p>
      <div className="gym-attendance-heatmap" role="group" aria-label="Weekly gym visits">{heatmap.map(day=>square(day,true))}</div>
    </div>}
    <div className="gym-attendance-legend text-xs text-zinc-400"><span><i data-visited="true"/> Gym visit</span><span><i/> No visit recorded</span></div>
    <div className="gym-attendance-details">
      <div><p className="font-semibold">{dateLabel(selected)}</p><p className="text-sm text-zinc-400">{visits.has(selected)?"Gym visit recorded":"No visit recorded"}</p>{selectedWorkouts && <p className="text-sm text-zinc-400">{selectedWorkouts.length? selectedWorkouts.map(workout=>workout.title).join(" · ") : "No workouts logged"}</p>}</div>
      <button type="button" className={visits.has(selected)?"gym-secondary":"gym-primary"} onClick={()=>onMark(selected,!visits.has(selected))}>{visits.has(selected)?"Clear gym visit":"Mark gym visit"}</button>
    </div>
  </section>;
}
