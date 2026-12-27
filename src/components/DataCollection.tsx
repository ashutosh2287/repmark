"use client";

import AnimatedSelect from "@/components/AnimatedSelect";
import { useEffect, useRef, useState } from "react";
import { nutritionDay, nutritionDayFields } from "@/lib/nutrition-day";
import type { PoseDetector } from "@tensorflow-models/pose-detection";
import { downloadJsonl, normalizedLandmarks, type PoseFrame } from "@/lib/data-collection";

const exercises = {
  squat: { side: ["incomplete_depth","excess_torso_lean"], front: ["inward_knees"] },
  pushup: { side: ["incomplete_range","sagging_hips","raised_hips"] },
  bicep_curl: { side: ["incomplete_range","torso_swing","elbow_drift"] },
} as const;
type Exercise = keyof typeof exercises;
const randomId = () => crypto.randomUUID().replaceAll("-","");
const label = (value: string) => value.replaceAll("_"," ");
const mistakeDefinitions:Record<string,string> = {
  incomplete_depth:"Hip does not reach the agreed comfortable squat depth in this clip.",
  excess_torso_lean:"Torso leans substantially farther forward than the intended squat pattern.",
  inward_knees:"One or both knees visibly move inward relative to the feet in the front view.",
  incomplete_range:"A repetition reverses before reaching the agreed comfortable endpoint.",
  sagging_hips:"Hips visibly fall below the shoulder-to-ankle body line.",
  raised_hips:"Hips visibly rise above the shoulder-to-ankle body line.",
  torso_swing:"Trunk visibly rocks to help lift the curl.",
  elbow_drift:"Upper arm visibly moves forward or backward during the curl."
};

export default function DataCollection() {
  const [participant,setParticipant] = useState("");
  const [consent,setConsent] = useState(false);
  const [tab,setTab] = useState<"form"|"nutrition">("form");
  return <div className="space-y-5"><div><h1 className="gym-title">Model data collection</h1><p className="gym-subtitle">Private local dataset collection · no video upload or account identifiers</p></div>
    <section className="gym-card space-y-3"><h2>Participant consent</h2>
      <label className="gym-field">Random participant ID<input value={participant} onChange={e=>{setParticipant(e.target.value);setConsent(false);}} placeholder="Generate and retain the same ID for each participant"/></label>
      <button className="gym-secondary" onClick={()=>{setParticipant(randomId());setConsent(false);}}>Generate random ID</button>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I confirm the participant is an adult and has explicitly consented to use these de-identified measurements for Repmark model development.</label>
      <p className="text-xs text-zinc-400">Retain the random ID outside the app so the same person&apos;s recordings remain in one dataset split. Do not enter names, email addresses or account IDs. Landmark and nutrition data remain sensitive.</p>
    </section>
    <div className="flex gap-2"><button className={tab==="form"?"gym-primary":"gym-secondary"} onClick={()=>setTab("form")}>Exercise recording</button><button className={tab==="nutrition"?"gym-primary":"gym-secondary"} onClick={()=>setTab("nutrition")}>Nutrition logging</button></div>
    {consent && /^[a-f0-9]{32}$/.test(participant) ? (tab==="form"?<FormCollector key={participant} participant={participant}/>:<NutritionCollector key={participant} participant={participant}/>) : <p className="gym-card text-zinc-400">Generate or enter a valid random participant ID and confirm consent to begin.</p>}
  </div>;
}

function FormCollector({participant}:{participant:string}) {
  const [exercise,setExercise]=useState<Exercise>("squat");
  const [view,setView]=useState<"side"|"front">("side");
  const [status,setStatus]=useState<"idle"|"loading"|"recording"|"review">("idle");
  const [frames,setFrames]=useState<PoseFrame[]>([]);
  const [events,setEvents]=useState("");
  const [mistakes,setMistakes]=useState<string[]>([]);
  const [reviewed,setReviewed]=useState(false);
  const [error,setError]=useState("");
  const [clips,setClips]=useState<unknown[]>([]);
  const [elapsed,setElapsed]=useState(0);
  const video=useRef<HTMLVideoElement>(null);
  const stream=useRef<MediaStream|null>(null);
  const capture=useRef<PoseFrame[]>([]);
  const markers=useRef<number[]>([]);
  const startTime=useRef(0);
  const generation=useRef(0);
  const active=status==="loading"||status==="recording";
  const available:readonly string[]=exercise==="squat"?exercises.squat[view]:exercises[exercise].side;

  function stopResources() {
    generation.current++;
    stream.current?.getTracks().forEach(track=>track.stop());
    stream.current=null;
    if(video.current)video.current.srcObject=null;
    // In-flight inference disposes its own detector after observing generation change.
  }
  useEffect(()=>()=>{stopResources();},[]);

  function finish() {
    stopResources();
    const snapshot=[...capture.current];
    setFrames(snapshot);
    setEvents(markers.current.filter(ms=>ms<=(snapshot.at(-1)?.ms??0)).join(", "));
    setStatus("review");setReviewed(false);
  }

  async function start() {
    if(active)return;
    setError("");setFrames([]);setEvents("");setMistakes([]);setReviewed(false);setElapsed(0);
    capture.current=[];markers.current=[];setStatus("loading");
    const run=++generation.current;
    let localDetector:PoseDetector|null=null;
    try {
      const media=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:false});
      if(run!==generation.current){media.getTracks().forEach(track=>track.stop());return;}
      stream.current=media;
      if(!video.current)throw Error("Camera preview unavailable");
      video.current.srcObject=media;await video.current.play();
      const tf=await import("@tensorflow/tfjs");
      const poseDetection=await import("@tensorflow-models/pose-detection");
      if(!await tf.setBackend("webgl").catch(()=>false))await tf.setBackend("cpu");
      await tf.ready();
      localDetector=await poseDetection.createDetector(poseDetection.SupportedModels.MoveNet,{modelType:poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,enableSmoothing:false});
      if(run!==generation.current){localDetector.dispose();return;}
      startTime.current=performance.now();setStatus("recording");
      const infer=async()=>{
        if(run!==generation.current){localDetector?.dispose();return;}
        try {
          const ms=Math.round(performance.now()-startTime.current);
          if(ms>=60000||capture.current.length>=600){finish();localDetector?.dispose();return;}
          const poses=await localDetector!.estimatePoses(video.current!);
          if(run!==generation.current){localDetector?.dispose();return;}
          capture.current.push({ms,joints:normalizedLandmarks(poses[0]?.keypoints??[])});
          setElapsed(Math.floor(ms/1000));
          window.setTimeout(()=>void infer(),Math.max(0,100-(performance.now()-startTime.current-ms)));
        }catch(e){if(run===generation.current){setError(e instanceof Error?e.message:"Tracking failed");finish();}localDetector?.dispose();}
      };
      void infer();
    }catch(e){if(run===generation.current){stopResources();setError(e instanceof Error?e.message:"Camera initialization failed");setStatus("idle");}localDetector?.dispose();}
  }

  function addClip() {
    const markers=events.trim()?events.split(",").map(value=>Number(value.trim())):[];
    if(frames.length<20||!reviewed||(!markers.length&&!mistakes.some(value=>value==="incomplete_depth"||value==="incomplete_range"))||markers.some((value,i)=>!Number.isFinite(value)||value<frames[0].ms||value>frames.at(-1)!.ms||(i>0&&value<=markers[i-1]))){
      setError("Capture at least 20 frames and review ordered rep completion timestamps within the captured interval.");return;
    }
    const clip={clip_id:randomId(),participant_id:participant,exercise,camera_angle:view,consent:true,adult:true,model:"movenet-singlepose-lightning-v4",fps_target:10,frames,rep_events_ms:markers,mistakes,annotation_reviewed:true};
    setClips(previous=>[...previous,clip]);setStatus("idle");setError("");
  }

  return <section className="gym-card space-y-4"><h2>Record and label movement</h2><p className="text-sm text-zinc-400">An independent observer should watch the exercise and mark each completed rep. Only pose coordinates, timestamps and labels are exported. The camera uses the existing MoveNet foundation and may need its model files from the network.</p>
    {error&&<p role="alert" className="gym-error">{error}</p>}
    <div className="grid sm:grid-cols-2 gap-3"><label className="gym-field">Exercise<AnimatedSelect label="Exercise" disabled={active||status==="review"} value={exercise} onValueChange={selectedValue =>{setExercise(selectedValue as Exercise);setView("side");}}>{Object.keys(exercises).map(value=><option key={value} value={value}>{label(value)}</option>)}</AnimatedSelect></label>
    <label className="gym-field">Camera angle<AnimatedSelect label="Camera angle" disabled={active||status==="review"} value={view} onValueChange={selectedValue =>setView(selectedValue as typeof view)}><option value="side">Side</option>{exercise==="squat"&&<option value="front">Front</option>}</AnimatedSelect></label></div>
    <details className="rounded-lg bg-zinc-900 p-3 text-sm"><summary>Annotation guide for this camera view</summary><ul className="mt-2 space-y-2">{available.map(value=><li key={value}><strong>{label(value)}</strong> · {mistakeDefinitions[value]}</li>)}</ul><p className="mt-2 text-xs text-zinc-400">Agree on a comfortable intended range before recording. Mark only clearly observable deviations and skip uncertain clips. Never perform painful or deliberately unsafe movements to collect labels.</p></details>
    <video ref={video} muted playsInline className="w-full aspect-video object-contain rounded-xl bg-zinc-950"/>
    <div className="flex flex-wrap gap-2">{status==="idle"&&<button className="gym-primary" onClick={start}>Start recording</button>}{status==="loading"&&<button className="gym-secondary" onClick={()=>{stopResources();setStatus("idle");}}>Cancel loading</button>}{status==="recording"&&<><button className="gym-primary" onClick={()=>{markers.current.push(Math.round(performance.now()-startTime.current));setEvents(markers.current.join(", "));}}>Mark completed rep</button><button className="gym-secondary" onClick={finish}>Stop recording</button><span className="text-sm">{elapsed}s · {markers.current.length} marked reps</span></>}</div>
    {status==="review"&&<div className="space-y-3"><p className="font-semibold">Review {frames.length} captured frames</p>
      <label className="gym-field">Rep completion times in milliseconds (comma separated)<input value={events} onChange={e=>{setEvents(e.target.value);setReviewed(false);}}/></label>
      <p className="text-sm text-zinc-400">Mark only observed issues visible from this camera angle. An empty selection means the observer found none of the listed issues.</p>
      {available.map(value=><label key={value} className="flex gap-2 text-sm"><input type="checkbox" checked={mistakes.includes(value)} onChange={e=>{setMistakes(previous=>e.target.checked?[...previous,value]:previous.filter(x=>x!==value));setReviewed(false);}}/>{label(value)} · {mistakeDefinitions[value]}</label>)}
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>Independent observer confirms rep times and selected visible mistakes.</label>
      <div className="flex gap-2"><button className="gym-primary" disabled={!reviewed} onClick={addClip}>Add labeled clip</button><button className="gym-secondary" onClick={()=>setStatus("idle")}>Discard current capture</button></div>
    </div>}
    <button className="gym-secondary" disabled={!clips.length||active} onClick={()=>downloadJsonl("clips.jsonl",clips)}>Export {clips.length} labeled clips</button>
    <p className="text-xs text-zinc-400">Export before leaving this page. The preparation command checks camera coverage, labels, duplicate sequences and person-separated splits.</p>
  </section>;
}

function NutritionCollector({participant}:{participant:string}) {
  const [eligible,setEligible]=useState(false);
  const [complete,setComplete]=useState(false);
  const [rows,setRows]=useState<Record<string,unknown>[]>([]);
  const [form,setForm]=useState({day:"",age:"",sex:"unspecified",pal_category:"inactive",height_cm:"",weight_kg:"",intake_kcal:"",steps:"",active_minutes:"",resistance_minutes:""});
  const [error,setError]=useState("");
  function add(event:React.FormEvent){
    event.preventDefault();setError("");
    let record: ReturnType<typeof nutritionDay>;
    try { record = nutritionDay(participant,form,eligible,complete); }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid record."); return; }
    if(rows.some(row=>row.day===record.day)){setError("This participant day is already recorded in this export.");return;}
    setRows(previous=>[...previous,record]);
    setForm(previous=>({...previous,day:String(record.day+1),weight_kg:"",intake_kcal:"",steps:"",active_minutes:"",resistance_minutes:""}));setComplete(false);
  }
  return <form className="gym-card space-y-4" onSubmit={add}><h2>Daily measured nutrition record</h2><p className="text-sm text-zinc-400">Log observed measurements, not calculator targets. Use consistent daily weighing and food logging. This collection does not generate meal or exercise prescriptions.</p>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/>Adult participant is eligible for personalized modeling; pregnancy, eating-disorder history or relevant medical conditions require professional review first. Do not disclose the reason in this dataset.</label>
    <div className="grid sm:grid-cols-2 gap-3">{nutritionDayFields.map(([key,title])=><label key={key} className="gym-field">{title}<input required type="number" step="any" value={form[key]} onChange={e=>setForm(previous=>({...previous,[key]:e.target.value}))}/></label>)}<label className="gym-field">Calculation basis<AnimatedSelect label="Calculation basis" value={form.sex} onValueChange={selectedValue =>setForm(previous=>({...previous,sex:selectedValue}))}><option value="unspecified">Unspecified</option><option value="male">Male</option><option value="female">Female</option></AnimatedSelect></label><label className="gym-field">Whole-day activity<AnimatedSelect label="Whole-day activity" value={form.pal_category} onValueChange={selectedValue =>setForm(previous=>({...previous,pal_category:selectedValue}))}><option value="inactive">Inactive</option><option value="low_active">Low active</option><option value="active">Active</option><option value="very_active">Very active</option></AnimatedSelect></label></div>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={complete} onChange={e=>setComplete(e.target.checked)}/>Food intake logging for this day is complete.</label>
    {error&&<p role="alert" className="gym-error">{error}</p>}
    <div className="flex flex-wrap gap-2"><button className="gym-primary" disabled={!eligible||!complete}>Add measured day</button><button type="button" className="gym-secondary" disabled={!rows.length} onClick={()=>downloadJsonl("daily.jsonl",rows)}>Export {rows.length} days</button></div>
    <p className="text-xs text-zinc-400">Export before leaving. Combine consecutive records locally; do not upload private records to the repository.</p>
  </form>;
}
