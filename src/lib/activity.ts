import type { WalkDetails } from "./walk";
export type ActivityRecord = {
  walk_details?: WalkDetails | null;
  id:string; activity_date:string; scope:"walk"|"daily"; steps:number|null; distance_m:number|null;
  duration_ms:number; mode:"manual"|"outdoor"|"indoor"; step_source:"manual"|"motion"|"unknown";
  distance_source:"manual"|"gps"|"estimated"|"unknown"; time_zone:string; notes:string; version:number;
};
export type ActivityGoals={steps:number;distance_m:number};
export const defaultActivityGoals:ActivityGoals={steps:6000,distance_m:4000};
export type DailyHealthSteps = Readonly<Record<string, number>>;

export function activityTotals(records:ActivityRecord[],day?:string,healthSteps:DailyHealthSteps={}) {
  const dates=new Map<string,ActivityRecord[]>();
  for(const row of records){
    if(day&&row.activity_date!==day)continue;
    const list=dates.get(row.activity_date)??[];
    list.push(row);dates.set(row.activity_date,list);
  }
  for (const date of Object.keys(healthSteps)) {
    if ((!day || date === day) && !dates.has(date)) dates.set(date, []);
  }
  let steps:number|null=null,distance:number|null=null,duration=0,walks=0;
  for(const [date,rows] of dates){
    const daily=rows.find(row=>row.scope==="daily");
    const sessions=rows.filter(row=>row.scope==="walk");
    const metric=(key:"steps"|"distance_m")=>daily?.[key]??(sessions.some(row=>row[key]!==null)?sessions.reduce((sum,row)=>sum+(row[key]??0),0):null);
    const dailySteps=daily?.steps ?? healthSteps[date] ?? metric("steps"),dailyDistance=metric("distance_m");
    if(dailySteps!==null)steps=(steps??0)+dailySteps;
    if(dailyDistance!==null)distance=(distance??0)+dailyDistance;
    duration+=sessions.reduce((sum,row)=>sum+row.duration_ms,0);
    walks+=sessions.length;
  }
  return {steps,distance,duration,walks,fullDay:!!day&&records.some(row=>row.activity_date===day&&row.scope==="daily")};
}

export function dailyStepSource(records:ActivityRecord[],day:string,healthSteps:DailyHealthSteps) {
  if (records.some(row=>row.activity_date===day && row.scope==="daily" && row.steps!==null)) return "manual";
  return healthSteps[day]===undefined ? "walks" : "health";
}

export type LocationSample={latitude:number;longitude:number;accuracy:number;timestamp:number};
export function distanceBetween(a:LocationSample,b:LocationSample) {
  const radians=(n:number)=>n*Math.PI/180;
  const dLat=radians(b.latitude-a.latitude),dLon=radians(b.longitude-a.longitude);
  const h=Math.sin(dLat/2)**2+Math.cos(radians(a.latitude))*Math.cos(radians(b.latitude))*Math.sin(dLon/2)**2;
  return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function acceptLocation(previous:LocationSample|null,next:LocationSample,maxSpeed=4.5) {
  if(!Number.isFinite(next.latitude)||Math.abs(next.latitude)>90||!Number.isFinite(next.longitude)||Math.abs(next.longitude)>180||!Number.isFinite(next.timestamp)||!Number.isFinite(next.accuracy)||next.accuracy<0||next.accuracy>35)return {sample:previous,metres:0};
  if(!previous)return {sample:next,metres:0};
  const seconds=(next.timestamp-previous.timestamp)/1000;
  if(seconds<=0)return {sample:previous,metres:0};
  if(seconds>30)return {sample:next,metres:0};
  const metres=distanceBetween(previous,next);
  if(metres<Math.max(4,Math.min(previous.accuracy,next.accuracy)*.45))return {sample:previous,metres:0};
  if(metres/seconds>maxSpeed)return {sample:next,metres:0};
  return {sample:next,metres};
}

export function formatDistance(value:number|null){return value===null?"—":(value/1000).toFixed(2)+" km";}
export function formatActivityTime(ms:number){const s=Math.floor(ms/1000);return Math.floor(s/3600)>0?`${Math.floor(s/3600)}h ${Math.floor(s%3600/60)}m`:`${Math.floor(s/60)}m ${s%60}s`;}
export function formatPace(ms:number,metres:number|null){if(!metres||metres<20||!ms)return "—";const seconds=Math.round(ms/metres);return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")} /km`;}
