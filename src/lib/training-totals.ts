import { localDate, tracksTime, type Workout } from "./workout-log";
import { exerciseBodyPart, movementKey } from "./workout-history";

export const periods=["All time","Today","Yesterday","This month","Last month","This year","Choose month","Choose year"] as const;
export type Period=typeof periods[number];
export function periodPrefix(period:Period,today:string,month:string,year:string) {
  const date=new Date(today+"T12:00:00");
  switch(period){
    case "Today": return today;
    case "Yesterday": date.setDate(date.getDate()-1); return localDate(date);
    case "This month": return today.slice(0,7);
    case "Last month": date.setDate(1);date.setMonth(date.getMonth()-1);return localDate(date).slice(0,7);
    case "This year": return today.slice(0,4);
    case "Choose month": return month || "none";
    case "Choose year": return year || "none";
    default: return "";
  }
}

type Counts={sessions:number;sets:number;reps:number;warmups:number;seconds:number};
const zero=():Counts=>({sessions:0,sets:0,reps:0,warmups:0,seconds:0});
export const durationMs=(w:Workout)=>w.durationMs??w.minutes*60000;
export function trainingTime(ms:number) {
  const s=Math.floor(ms/1000), minutes=Math.floor(s/60);
  return minutes>=60 ? Math.floor(minutes/60)+" hr "+minutes%60+" min" : minutes ? minutes+" min"+(s%60?" "+s%60+" s":"") : s+" s";
}
export function trainingTotals(workouts:Workout[]) {
  const total=zero(), parts=new Map<string,Counts>(), exercises=new Map<string,Counts>();
  const names=new Map<string,string>();
  let time=0;
  for(const w of workouts){
    if(w.kind!=="session") continue;
    total.sessions++;
    time+=durationMs(w);
    const seenParts=new Set<string>(), seenExercises=new Set<string>();
    for(const ex of w.exercises){
      const done=ex.sets.filter(set=>set.done);
      if(!done.length) continue;
      const part=exerciseBodyPart(ex)??"Unassigned", key=movementKey(ex.name);
      names.set(key,ex.name);
      const p=parts.get(part)??zero(), e=exercises.get(key)??zero();
      parts.set(part,p); exercises.set(key,e);
      if(!seenParts.has(part)) p.sessions++;
      if(!seenExercises.has(key)) e.sessions++;
      seenParts.add(part);seenExercises.add(key);
      for(const set of done) for(const counts of [total,p,e]){
        if(set.warmup){counts.warmups++;continue;}
        counts.sets++;
        if(tracksTime(ex.mode)) counts.seconds+=set.seconds??0;
        else counts.reps+=set.reps??0;
      }
    }
  }
  return {total,time,parts,exercises,names};
}
