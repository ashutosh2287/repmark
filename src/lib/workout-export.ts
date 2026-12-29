import type { SavedWorkout } from "./workout-log";
import type { LocalWorkout, WorkoutLogState } from "./workout-storage";
import { sameValue } from "./workout-merge";

function exportEntry(row:LocalWorkout) {
  return { workout:row.workout, version:row.version, createdAt:row.createdAt,
    syncStatus:row.pending??"saved", conflict:!!row.conflict };
}

/** A portable snapshot, including local work that has not synced yet. */
export function makeWorkoutExport(state:WorkoutLogState,cloud:SavedWorkout[]|null,exportedAt=new Date().toISOString()) {
  const local=new Map(state.entries.map(row=>[row.workout.id,row]));
  const merged=new Map<string,LocalWorkout>((cloud??state.entries).map(row=>[row.workout.id,row]));
  if(cloud)for(const row of local.values())if(row.pending)merged.set(row.workout.id,row);
  const workouts=[...merged.values()].filter(row=>row.pending!=="delete")
    .sort((a,b)=>b.workout.date.localeCompare(a.workout.date)||a.workout.id.localeCompare(b.workout.id))
    .map(exportEntry);
  const pendingDeletes=state.entries.filter(row=>row.pending==="delete").map(exportEntry);
  const cloudAlternatives=(cloud??[]).filter(row=>{
    const device=local.get(row.workout.id);
    return device?.pending==="save" && !sameValue(device.workout,row.workout);
  }).map(exportEntry);
  return {
    format:"repmark.workouts",schemaVersion:1,exportedAt,
    scope:cloud?"cloud-and-device":"device-only",
    units:{load:"kg",elapsed:"ms",setDuration:"s",legacyWorkoutDuration:"min"},
    workouts,pendingDeletes,cloudAlternatives,
    unfinishedDraft:state.draft,
    recoveredDrafts:state.recoveries??[],
  };
}

export function downloadWorkoutExport(data:ReturnType<typeof makeWorkoutExport>,date:string) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const anchor=document.createElement("a");
  anchor.href=url;anchor.download="repmark-workouts-"+date+".json";
  document.body.append(anchor);anchor.click();anchor.remove();
  // Give the browser time to consume the object URL before releasing it.
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
