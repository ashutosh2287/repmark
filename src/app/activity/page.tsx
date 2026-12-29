"use client";

import { useCallback,useEffect,useRef,useState,type FormEvent } from "react";
import { useSession } from "@supabase/auth-helpers-react";
import { acceptLocation,activityTotals,formatActivityTime,formatDistance,formatPace,type ActivityRecord,type LocationSample } from "@/lib/activity";
import { useActivity } from "@/lib/use-activity";
import { localDate } from "@/lib/workout-log";

type Draft={id:string;date:string;mode:"outdoor"|"indoor";steps:number|null;metres:number|null;elapsed:number;startedAt:number|null;timeZone:string};
const timezone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";
const initialRecord=(date:string):ActivityRecord=>({id:crypto.randomUUID(),activity_date:date,scope:"walk",steps:null,distance_m:null,duration_ms:0,mode:"manual",step_source:"unknown",distance_source:"unknown",notes:"",time_zone:timezone(),version:0});

export default function ActivityPage(){const session=useSession();return session?<Activity key={session.user.id} userId={session.user.id}/>:null;}

function Activity({userId}:{userId:string}){
  const activity=useActivity(userId);
  const [date,setDate]=useState(localDate);
  const [period,setPeriod]=useState("week");
  const [mode,setMode]=useState<"outdoor"|"indoor">("outdoor");
  const [draft,setDraft]=useState<Draft|null>(null);
  const current=useRef<Draft|null>(null);
  const watch=useRef<number|null>(null);
  const motionCleanup=useRef<(()=>void)|null>(null);
  const [sensorStatus,setSensorStatus]=useState("");
  const [clock,setClock]=useState(Date.now);
  const [manual,setManual]=useState<ActivityRecord|null>(null);
  const [stepLength,setStepLength]=useState("");
  const [notice,setNotice]=useState("");
  const draftKey=`repmark-activity-draft:${userId}`;

  useEffect(()=>{
    if(process.env.NODE_ENV!=="production"||!navigator.onLine||!("serviceWorker" in navigator))return;
    const warm=()=>{if(navigator.serviceWorker.controller)void fetch("/activity",{headers:{Accept:"text/html","X-Repmark-Warm-Shell":"1"},cache:"no-cache"}).catch(()=>undefined);};
    if(navigator.serviceWorker.controller)warm();else navigator.serviceWorker.addEventListener("controllerchange",warm,{once:true});
    return ()=>navigator.serviceWorker.removeEventListener("controllerchange",warm);
  },[]);

  const checkpoint=useCallback((next:Draft|null)=>{
    current.current=next;setDraft(next);
    try{if(next)localStorage.setItem(draftKey,JSON.stringify(next));else localStorage.removeItem(draftKey);}catch{setNotice("The walk could only be retained in this open page.");}
  },[draftKey]);
  const stopSensors=useCallback(()=>{
    if(watch.current!==null){navigator.geolocation.clearWatch(watch.current);watch.current=null;}
    motionCleanup.current?.();motionCleanup.current=null;
  },[]);
  const pause=useCallback(()=>{
    stopSensors();const value=current.current;
    if(value?.startedAt!==null&&value){checkpoint({...value,elapsed:value.elapsed+Math.max(0,Date.now()-value.startedAt),startedAt:null});}
  },[checkpoint,stopSensors]);
  useEffect(()=>{
    try{const saved=JSON.parse(localStorage.getItem(draftKey)??"null") as Draft|null;if(saved)checkpoint({...saved,startedAt:null});}catch{}
    const hide=()=>{if(document.hidden&&current.current?.startedAt){pause();setSensorStatus("Tracking paused while the page was hidden. Resume when ready.");}};
    document.addEventListener("visibilitychange",hide);window.addEventListener("pagehide",pause);
    return ()=>{document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",pause);stopSensors();const saved=current.current;if(saved?.startedAt){try{localStorage.setItem(draftKey,JSON.stringify({...saved,startedAt:null,elapsed:saved.elapsed+Math.max(0,Date.now()-saved.startedAt)}));}catch{}}};
  },[checkpoint,draftKey,pause,stopSensors]);
  useEffect(()=>{
    if(!draft?.startedAt)return;
    const timer=window.setInterval(()=>{setClock(Date.now());const value=current.current;if(value?.startedAt){try{localStorage.setItem(draftKey,JSON.stringify({...value,elapsed:value.elapsed+Math.max(0,Date.now()-value.startedAt),startedAt:null}));}catch{}}},1000);
    return ()=>clearInterval(timer);
  },[draft?.startedAt,draftKey]);

  async function start(){
    if(current.current?.startedAt)return;
    setNotice("");setSensorStatus("Starting sensors…");
    const next=current.current??{id:crypto.randomUUID(),date:localDate(),mode,steps:null,metres:null,elapsed:0,startedAt:null,timeZone:timezone()};
    const running={...next,startedAt:Date.now()};checkpoint(running);setClock(Date.now());
    let motionSupported=false;
    if(typeof DeviceMotionEvent!=="undefined"){
      try{
        const sensor=DeviceMotionEvent as typeof DeviceMotionEvent & {requestPermission?:()=>Promise<string>};
        motionSupported=!sensor.requestPermission||await sensor.requestPermission()==="granted";
      }catch{}
    }
    if(!current.current?.startedAt||current.current.id!==running.id)return;
    if(motionSupported){
      let baseline:number|null=null,lastPeak=0,above=false;
      const motion=(event:DeviceMotionEvent)=>{
        const value=current.current,acc=event.accelerationIncludingGravity;
        if(!value?.startedAt||!acc||acc.x===null||acc.y===null||acc.z===null)return;
        const magnitude=Math.hypot(acc.x,acc.y,acc.z);
        if(!Number.isFinite(magnitude))return;
        baseline=baseline===null?magnitude:baseline*.9+magnitude*.1;
        const filtered=magnitude-baseline,now=Date.now();
        if(value.steps===null)checkpoint({...value,steps:0});
        if(filtered>1.25&&!above&&now-lastPeak>300){above=true;lastPeak=now;const latest=current.current;if(latest)checkpoint({...latest,steps:(latest.steps??0)+1});}
        if(filtered<.25)above=false;
      };
      window.addEventListener("devicemotion",motion);motionCleanup.current=()=>window.removeEventListener("devicemotion",motion);
    }
    if(running.mode==="outdoor"&&navigator.geolocation){
      let previous:LocationSample|null=null;
      watch.current=navigator.geolocation.watchPosition(position=>{
        const value=current.current;if(!value?.startedAt)return;
        const point={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,timestamp:position.timestamp};
        const result=acceptLocation(previous,point);previous=result.sample;
        if(result.sample===point)checkpoint({...value,metres:(value.metres??0)+result.metres});
        setSensorStatus(position.coords.accuracy<=35?"GPS connected · estimated motion steps when available":"Waiting for a more accurate GPS signal");
      },()=>setSensorStatus("GPS unavailable. You can enter the distance manually when finishing."),{enableHighAccuracy:true,maximumAge:0,timeout:15000});
    }
    setSensorStatus(running.mode==="outdoor"?"Waiting for GPS and motion samples":motionSupported?"Indoor motion tracking · enter distance after finishing":"Motion is unavailable · manual entry available");
  }
  function finish(){
    pause();const value=current.current;if(!value)return;
    setManual({...initialRecord(value.date),id:value.id,mode:value.mode,steps:value.steps,distance_m:value.metres===null?null:Math.round(value.metres),duration_ms:Math.min(86400000,value.elapsed),step_source:value.steps===null?"unknown":"motion",distance_source:value.metres===null?"unknown":"gps",time_zone:value.timeZone});
  }
  function saveRecord(event:FormEvent){
    event.preventDefault();if(!manual)return;
    if(manual.steps===null&&manual.distance_m===null&&manual.duration_ms===0){setNotice("Enter steps, distance or walking time.");return;}
    const existing=manual.scope==="daily"?activity.records.find(row=>row.scope==="daily"&&row.activity_date===manual.activity_date):undefined;
    const record=existing?{...manual,id:existing.id,version:existing.version}:manual;
    if(activity.save(record)){if(current.current?.id===manual.id)checkpoint(null);setManual(null);setNotice("Activity saved on this device. It will sync when connected.");}
  }
  const totals=activityTotals(activity.records,date);
  const elapsed=(draft?.elapsed??0)+(draft?.startedAt?Math.max(0,clock-draft.startedAt):0);
  const percentage=Math.min(100,(totals.steps??0)/activity.goals.steps*100);
  const startDate=new Date(date+"T12:00:00");if(period==="week")startDate.setDate(startDate.getDate()-6);else if(period==="month")startDate.setDate(1);else startDate.setMonth(0,1);
  const filtered=activity.records.filter(row=>row.activity_date>=localDate(startDate)&&row.activity_date<=date);
  const rangeTotals=activityTotals(filtered);
  function exportActivity(){
    const blob=new Blob([JSON.stringify({format:"repmark-activity-v1",exportedAt:new Date().toISOString(),goals:activity.goals,records:activity.records,pending:activity.pending,draft:current.current},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`repmark-activity-${localDate()}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const days=Array.from({length:7},(_,index)=>{const day=new Date(date+"T12:00:00");day.setDate(day.getDate()-6+index);const key=localDate(day);return {key,label:day.toLocaleDateString(undefined,{weekday:"short"}),steps:activityTotals(activity.records,key).steps};});
  return <div className="space-y-6">
    <header className="flex flex-wrap justify-between items-center gap-3"><div><h1 className="gym-title">Activity</h1><p className="gym-subtitle">Track walking, steps and distance. Your gym workout history stays separate.</p></div><button type="button" className="gym-secondary" onClick={exportActivity}>Export activity</button></header>
    {activity.error&&<div className="gym-error" role="alert">{activity.error} <button className="gym-secondary" onClick={()=>void activity.sync()}>Retry sync</button>{activity.pending>0&&<button className="gym-secondary" onClick={()=>{if(window.confirm("Discard unsynced activity changes and reload your saved cloud records?"))activity.discardPending();}}>Discard pending changes</button>}</div>}
    {notice&&<div className="gym-card" role="status">{notice}</div>}
    <section className="gym-card space-y-4"><div className="flex flex-wrap justify-between gap-3 items-center"><h2>Daily activity</h2><label className="gym-field">Date<input type="date" max={localDate()} value={date} onChange={e=>{if(e.target.value)setDate(e.target.value);}}/></label></div>
      <div className="gym-activity-overview"><div className="gym-activity-ring" style={{background:`conic-gradient(#f97316 ${percentage}%,#80808035 0)`}}><div><strong>{totals.steps?.toLocaleString()??"—"}</strong><span>{totals.fullDay?"Daily steps":"Recorded steps"}</span></div></div><div className="space-y-3"><div><p className="gym-subtitle">Walking distance</p><strong className="gym-metric">{formatDistance(totals.distance)}</strong></div><div><p className="gym-subtitle">Walk time</p><strong>{formatActivityTime(totals.duration)}</strong></div><p className="gym-subtitle">Goal {activity.goals.steps.toLocaleString()} steps · {formatDistance(activity.goals.distance_m)}</p></div></div>
      <p className="gym-subtitle">{totals.fullDay?"Includes a full-day manual total.":"Only walks recorded in Repmark contribute here."} {activity.pending?`${activity.pending} pending sync`:""}</p>
      <div className="flex flex-wrap gap-2"><button className="gym-primary" onClick={()=>{if(!draft){setManual(null);void start();}else document.getElementById("live-walk")?.scrollIntoView({behavior:"smooth"});}}>{draft?"Go to walk":"Start walk"}</button><button className="gym-secondary" onClick={()=>setManual(initialRecord(date))}>Log manually</button><button className="gym-secondary" onClick={()=>setManual({...initialRecord(date),scope:"daily"})}>Enter daily totals</button></div>
    </section>
    <section id="live-walk" className="gym-card space-y-4"><h2>Walking tracker</h2>{draft?<><p className="gym-subtitle" role="status">{sensorStatus||"Saved walk ready to resume"}</p><div className="grid grid-cols-2 sm:grid-cols-3 gap-3"><div><p className="gym-subtitle">Active time</p><strong className="gym-metric">{formatActivityTime(elapsed)}</strong></div><div><p className="gym-subtitle">Estimated steps</p><strong className="gym-metric">{draft.steps??"—"}</strong></div><div><p className="gym-subtitle">GPS distance</p><strong className="gym-metric">{formatDistance(draft.metres)}</strong></div></div>
      <p className="gym-subtitle">Average pace {formatPace(elapsed,draft.metres)}</p><div className="flex flex-wrap gap-2">{draft.startedAt?<button className="gym-secondary" onClick={pause}>Pause</button>:<button className="gym-primary" onClick={()=>void start()}>Resume</button>}<button className="gym-primary" onClick={finish}>Finish walk</button><button className="gym-secondary" onClick={()=>{if(window.confirm("Discard this unfinished walk?")){pause();checkpoint(null);setManual(null);}}}>Discard</button></div>
      <p className="gym-subtitle">Keep this page visible during tracking. GPS and step estimates may be incomplete if the screen locks.</p></>:<><label className="gym-field">Walking mode<select value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="outdoor">Outdoor · GPS</option><option value="indoor">Indoor · motion and manual distance</option></select></label><button className="gym-primary" onClick={()=>void start()}>Begin walking</button></>}</section>
    {manual&&<section className="gym-card space-y-4"><h2>{manual.scope==="daily"?"Daily totals":"Save walking activity"}</h2><form className="space-y-3" onSubmit={saveRecord}><div className="grid sm:grid-cols-2 gap-3"><label className="gym-field">Activity date<input required type="date" max={localDate()} value={manual.activity_date} onChange={e=>setManual({...manual,activity_date:e.target.value})}/></label><label className="gym-field">Steps<input type="number" min="0" max="200000" step="1" inputMode="numeric" value={manual.steps??""} onChange={e=>setManual({...manual,steps:e.target.value===""?null:Number(e.target.value),step_source:e.target.value===""?"unknown":"manual"})}/></label><label className="gym-field">Distance (km)<input type="number" min="0" max="500" step="0.001" inputMode="decimal" value={manual.distance_m===null?"":manual.distance_m/1000} onChange={e=>setManual({...manual,distance_m:e.target.value===""?null:Math.round(Number(e.target.value)*1000),distance_source:e.target.value===""?"unknown":"manual"})}/></label>{manual.scope==="walk"&&<label className="gym-field">Walking minutes<input type="number" min="0" max="1440" step="0.01" value={Math.round(manual.duration_ms/600)/100} onChange={e=>setManual({...manual,duration_ms:Math.round(Number(e.target.value)*60000)})}/></label>}</div>{manual.mode==="indoor"&&<div className="flex flex-wrap items-end gap-2"><label className="gym-field">Measured step length (cm)<input type="number" min="20" max="150" step="0.1" value={stepLength} onChange={e=>setStepLength(e.target.value)}/></label><button type="button" className="gym-secondary" disabled={manual.steps===null||Number(stepLength)<20||Number(stepLength)>150} onClick={()=>setManual({...manual,distance_m:Math.round((manual.steps??0)*Number(stepLength)/100),distance_source:"estimated"})}>Estimate distance</button></div>}<label className="gym-field">Notes<textarea maxLength={1000} value={manual.notes} onChange={e=>setManual({...manual,notes:e.target.value})}/></label><p className="gym-subtitle">Leave an unknown measurement blank. Daily totals include any walks already recorded for that date.</p><button className="gym-primary">Save activity</button> <button type="button" className="gym-secondary" onClick={()=>setManual(null)}>Cancel</button></form></section>}
    <section className="gym-card space-y-3"><h2>Activity goals</h2><form key={JSON.stringify(activity.goals)} className="flex flex-wrap items-end gap-3" onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);activity.saveGoals({steps:Number(data.get("steps")),distance_m:Math.round(Number(data.get("distance"))*1000)});}}><label className="gym-field">Daily step goal<input name="steps" type="number" min="1" max="200000" required defaultValue={activity.goals.steps}/></label><label className="gym-field">Distance goal (km)<input name="distance" type="number" min="0.001" max="500" step="0.001" required defaultValue={activity.goals.distance_m/1000}/></label><button className="gym-primary">Save goals</button></form></section>
    <section className="gym-card space-y-3"><h2>Last seven days</h2><div className="gym-activity-trend">{days.map(day=><div key={day.key}><span>{day.steps?.toLocaleString()??"—"}</span><i style={{height:Math.max(3,Math.min(100,(day.steps??0)/Math.max(activity.goals.steps,...days.map(d=>d.steps??0))*100))+"%"}}/><span>{day.label}</span></div>)}</div></section>
    <section className="gym-card space-y-3"><div className="flex gap-2 flex-wrap justify-between items-center"><h2>Activity history</h2><label className="gym-field">Period<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="week">Last 7 days</option><option value="month">This month</option><option value="year">This year</option></select></label></div><p>{rangeTotals.steps?.toLocaleString()??"—"} steps · {formatDistance(rangeTotals.distance)} · {formatActivityTime(rangeTotals.duration)}</p>{filtered.length?<div className="space-y-2">{filtered.map(row=><article className="rounded-lg bg-zinc-900 p-3 flex flex-wrap justify-between gap-2" key={row.id}><div><strong>{row.activity_date} · {row.scope==="daily"?"Daily total":row.mode+" walk"}</strong><p className="gym-subtitle">{row.steps??"—"} steps · {formatDistance(row.distance_m)} · {formatActivityTime(row.duration_ms)}</p><p className="gym-subtitle">Steps: {row.step_source} · Distance: {row.distance_source}{row.notes?" · "+row.notes:""}</p></div><div className="flex gap-2"><button className="gym-secondary" onClick={()=>setManual(row)}>Edit</button><button className="gym-secondary" onClick={()=>{if(window.confirm("Delete this activity record?"))activity.save(row,true);}}>Delete</button></div></article>)}</div>:<p className="gym-subtitle">No activity logged for this period.</p>}</section>
  </div>;
}
