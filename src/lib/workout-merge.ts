import type { WorkoutLogState } from "./workout-storage";

// Compare persisted values by content; object identity changes across IndexedDB reads.
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a,b)) return true;
  if (!a || !b || typeof a!=="object" || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b)) return false;
  const left=a as Record<string,unknown>, right=b as Record<string,unknown>;
  return Array.from(new Set([...Object.keys(left),...Object.keys(right)])).every(key=>sameValue(left[key],right[key]));
}

export class WorkoutConflict extends Error {
  constructor() { super("This workout changed in another tab."); }
}

function mergeValue(base: unknown, proposed: unknown, latest: unknown): unknown {
  if (sameValue(base,proposed)) return latest;
  if (sameValue(base,latest) || sameValue(proposed,latest)) return proposed;
  if (Array.isArray(base) && Array.isArray(proposed) && Array.isArray(latest)) {
    // Concurrent field edits to the same rows can merge. Structural edits need
    // an explicit decision when both sides changed the collection.
    const ids=(rows:unknown[])=>rows.map(row=>row && typeof row==="object" && "id" in row ? row.id : null);
    const original=ids(base);
    if (original.every(id=>typeof id==="string") && sameValue(original,ids(proposed)) && sameValue(original,ids(latest))) {
      return base.map((row,i)=>mergeValue(row,proposed[i],latest[i]));
    }
    throw new WorkoutConflict();
  }
  if ([base,proposed,latest].every(value=>value && typeof value==="object" && !Array.isArray(value))) {
    const [before,after,current]=[base,proposed,latest] as Record<string,unknown>[];
    const result:Record<string,unknown>={};
    for (const key of new Set([...Object.keys(before),...Object.keys(after),...Object.keys(current)])) {
      result[key]=mergeValue(before[key],after[key],current[key]);
    }
    return result;
  }
  throw new WorkoutConflict();
}

export function mergeWorkoutChange(base:WorkoutLogState, proposed:WorkoutLogState, latest:WorkoutLogState):WorkoutLogState {
  // A newly opened, discarded or finished draft is a different editing context.
  if (!sameValue(base.draft,proposed.draft)) {
    if (base.draft?.workout.id!==latest.draft?.workout.id) throw new WorkoutConflict();
    if (base.draft?.workout.id!==proposed.draft?.workout.id && !sameValue(base.draft,latest.draft)) throw new WorkoutConflict();
  }
  const draft=mergeValue(base.draft,proposed.draft,latest.draft) as WorkoutLogState["draft"];
  const entries=mergeValue(base.entries,proposed.entries,latest.entries) as WorkoutLogState["entries"];
  const stopwatch=mergeValue(base.stopwatch,proposed.stopwatch,latest.stopwatch) as WorkoutLogState["stopwatch"];
  // Competing starts of two sets must not create two running set timers.
  if ((draft?.workout.exercises.flatMap(ex=>ex.sets).filter(set=>!set.done && set.startMs!==undefined).length??0)>1) throw new WorkoutConflict();
  const recoveries=mergeValue(base.recoveries,proposed.recoveries,latest.recoveries) as WorkoutLogState["recoveries"];
  return {...latest,draft,entries,stopwatch,recoveries};
}
