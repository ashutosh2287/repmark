"use client";

import { useCallback,useEffect,useState } from "react";
import { supabase } from "./supabase";
import { defaultActivityGoals,type ActivityGoals,type ActivityRecord } from "./activity";

type Pending={record:ActivityRecord;delete?:true};
type State={records:ActivityRecord[];pending:Record<string,Pending>;goals:ActivityGoals;goalPending?:boolean};
const empty:State={records:[],pending:{},goals:defaultActivityGoals};
const active=new Map<string,Promise<void>>();

export function useActivity(userId:string) {
  const key=`repmark-activity:${userId}`;
  const [state,setState]=useState<State>(empty);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const read=useCallback(()=>{try{return JSON.parse(localStorage.getItem(key)??"null") as State??empty;}catch{return empty;}},[key]);
  const write=useCallback((next:State)=>{localStorage.setItem(key,JSON.stringify(next));setState(next);window.dispatchEvent(new CustomEvent("repmark-activity-change",{detail:key}));},[key]);
  const sync=useCallback(async()=>{
    if(!userId||!navigator.onLine||active.has(key))return;
    const run=async()=>{
      if(localStorage.getItem(key)===null)write(read());
      const table=supabase.from("walking_activity");
      for(const [id,change] of Object.entries(read().pending)){
        const {data:remote,error:lookupError}=await table.select("version").eq("user_id",userId).eq("id",id).maybeSingle();
        if(lookupError)throw lookupError;
        const {record}=change;
        if(remote&&remote.version!==record.version&&remote.version!==record.version+1)throw Error("A walking record changed on another device. Review before retrying.");
        if(change.delete){
          if(remote){if(remote.version!==record.version)throw Error("The walking record changed after deletion was requested.");const {data,error}=await table.delete().eq("user_id",userId).eq("id",id).eq("version",remote.version).select("id");if(error||!data?.length)throw Error("Walking deletion changed elsewhere.");}
        }else if(remote){
          if(remote.version===record.version){const {data,error}=await table.update({...record,version:record.version+1}).eq("user_id",userId).eq("id",id).eq("version",record.version).select("id");if(error||!data?.length)throw Error("Walking update changed elsewhere.");}
          else {const {data,error}=await table.select("*").eq("user_id",userId).eq("id",id).single();if(error||Object.keys(record).some(k=>k!=="version"&&data[k]!==record[k as keyof ActivityRecord]))throw Error("Walking record changed elsewhere.");}
        }else if(record.version===0){const {error}=await table.insert({...record,user_id:userId,version:1});if(error)throw error;}
        else throw Error("This walking record was removed on another device.");
        if(localStorage.getItem(key)===null)return;
        const latest=read(),pending={...latest.pending},records=latest.records.filter(row=>row.id!==id);
        if(!change.delete)records.push({...record,version:record.version+1});
        if(JSON.stringify(pending[id])===JSON.stringify(change))delete pending[id];
        else if(pending[id]&&!change.delete&&pending[id].record.version===record.version)pending[id]={...pending[id],record:{...pending[id].record,version:record.version+1}};
        write({...latest,records,pending});
      }
      const start=read();
      if(start.goalPending){const {error}=await supabase.from("activity_goals").upsert({user_id:userId,...start.goals});if(error)throw error;if(localStorage.getItem(key)===null)return;const latest=read();if(JSON.stringify(latest.goals)===JSON.stringify(start.goals))write({...latest,goalPending:false});}
      const rows:ActivityRecord[]=[];
      for(let page=0;;page++){
        const {data,error}=await table.select("id,activity_date,scope,steps,distance_m,duration_ms,mode,step_source,distance_source,time_zone,notes,version").eq("user_id",userId).order("activity_date",{ascending:false}).order("id").range(page*250,page*250+249);
        if(error)throw error;
        rows.push(...data as ActivityRecord[]);if(data.length<250)break;
      }
      const {data:goals,error:goalError}=await supabase.from("activity_goals").select("steps,distance_m").eq("user_id",userId).maybeSingle();if(goalError)throw goalError;
      if(localStorage.getItem(key)===null)return;
      const latest=read();write({...latest,records:rows,goals:latest.goalPending?latest.goals:goals&&Number.isFinite(goals.steps)&&Number.isFinite(goals.distance_m)?goals:defaultActivityGoals});
      setError("");
    };
    const task=Promise.resolve(navigator.locks?navigator.locks.request(key,run):run()).then(()=>undefined).catch(()=>setError("Activity sync unavailable. Your pending entries remain on this device."));
    active.set(key,task);try{await task;}finally{active.delete(key);setLoading(false);}
  },[key,read,write,userId]);
  useEffect(()=>{
    const refresh=()=>setState(read());
    refresh();setLoading(false);void sync();
    const changed=(event:StorageEvent)=>{if(event.key===key)refresh();};
    const localChanged=(event:Event)=>{if((event as CustomEvent<string>).detail===key)refresh();};
    window.addEventListener("storage",changed);window.addEventListener("repmark-activity-change",localChanged);window.addEventListener("online",sync);window.addEventListener("focus",sync);
    return ()=>{window.removeEventListener("storage",changed);window.removeEventListener("repmark-activity-change",localChanged);window.removeEventListener("online",sync);window.removeEventListener("focus",sync);};
  },[key,read,sync]);
  function save(record:ActivityRecord,remove=false){
    try{const latest=read();write({...latest,pending:{...latest.pending,[record.id]:{record,...(remove?{delete:true as const}:{})}}});void (active.get(key)??Promise.resolve()).then(()=>sync());return true;}
    catch{setError("Could not save activity on this device.");return false;}
  }
  function saveGoals(goals:ActivityGoals){try{write({...read(),goals,goalPending:true});void (active.get(key)??Promise.resolve()).then(()=>sync());}catch{setError("Could not save activity goals.");}}
  function discardPending(){try{write({...read(),pending:{},goalPending:false});void (active.get(key)??Promise.resolve()).then(()=>sync());}catch{setError("Could not clear pending activity changes.");}}
  const records=new Map(state.records.map(row=>[row.id,row]));
  for(const {record,delete:removed} of Object.values(state.pending)){if(removed)records.delete(record.id);else records.set(record.id,record);}
  return {records:[...records.values()].sort((a,b)=>b.activity_date.localeCompare(a.activity_date)),goals:state.goals,pending:Object.keys(state.pending).length,error,loading,sync,save,saveGoals,discardPending};
}
