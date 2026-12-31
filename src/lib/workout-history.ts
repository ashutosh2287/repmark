import { exerciseCatalog, exerciseNameKey, type ExerciseCategory } from "./exercise-catalog";
import type { Workout, WorkoutExercise } from "./workout-log";

const catalogParts = new Map(exerciseCatalog.map(exercise=>[exerciseNameKey(exercise.name),exercise.category]));
const aliases = new Map<string,ExerciseCategory>([
  ["Barbell bench press","Chest"], ["Flat bench press","Chest"], ["Flat barbell bench press","Chest"],
  ["Bench press barbell","Chest"], ["Lat pull","Back"], ["Bent-over row","Back"],
  ["Shoulder press","Shoulders"], ["Preacher curl","Biceps"], ["Tricep pushdown","Triceps"],
].map(([name,part])=>[exerciseNameKey(name),part as ExerciseCategory]));

export function exerciseBodyPart(exercise: Pick<WorkoutExercise,"name"|"bodyPart">) {
  const key = exerciseNameKey(exercise.name);
  // An older catalog could save a Legs tag when replacing an exercise with this movement.
  if (key === "seatedgoodmorning" && exercise.bodyPart === "Legs") return catalogParts.get(key);
  return exercise.bodyPart ?? catalogParts.get(key) ?? aliases.get(key);
}

export function trainedBodyParts(workout: Workout) {
  const parts = new Set<ExerciseCategory>();
  for (const exercise of workout.exercises) {
    const part = exerciseBodyPart(exercise);
    if (part && exercise.sets.some(set=>set.done && !set.warmup)) parts.add(part);
  }
  return [...parts];
}

export function groupWorkoutHistory<T extends {workout: Workout}>(rows: T[], part: ExerciseCategory | "all", limit: number) {
  const days = new Map<string,{date:string; rows:T[]; parts:Set<ExerciseCategory>; matches:boolean}>();
  for (const row of rows) {
    const date = row.workout.date;
    const parts = trainedBodyParts(row.workout);
    const day = days.get(date) ?? {date,rows:[],parts:new Set<ExerciseCategory>(),matches:false};
    day.rows.push(row);
    parts.forEach(part=>day.parts.add(part));
    day.matches ||= part === "all" || parts.includes(part);
    days.set(date,day);
  }
  return [...days.values()].filter(day=>day.matches).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,limit);
}

const benchAliases = ["Barbell bench press", "Flat bench press", "Flat barbell bench press", "Bench press barbell"];
const movementAliases = new Map([
  ...benchAliases.map(name=>[exerciseNameKey(name), "Bench press"] as const),
  [exerciseNameKey("Lat pull"), "Lat pulldown"],
  [exerciseNameKey("Bent-over row"), "Barbell bent-over row"],
] as const);

export function movementKey(name:string) {
  const key=exerciseNameKey(name);
  return exerciseNameKey(movementAliases.get(key) ?? name);
}

export type PreviousExerciseSession = {date:string; exercises:WorkoutExercise[]};

export function previousExerciseSessions(
  entries:ReadonlyArray<{workout:Workout;createdAt?:string;pending?:string}>,
  currentId:string, currentDate:string, startedAt?:string,
) {
  const index=new Map<string,PreviousExerciseSession>();
  const saved=entries.find(row=>row.workout.id===currentId);
  const cutoff=Date.parse(startedAt ?? saved?.createdAt ?? "");
  const loggedAt=(row:typeof entries[number])=>Date.parse(row.workout.startedAt ?? row.createdAt ?? "");
  const eligible=entries.filter(row=>{
    const w=row.workout;
    if (row.pending==="delete" || w.kind!=="session" || w.id===currentId) return false;
    if (w.date!==currentDate) return w.date<currentDate;
    if (Number.isFinite(cutoff)) return loggedAt(row)<cutoff;
    return !saved;
  }).sort((a,b)=>b.workout.date.localeCompare(a.workout.date) || (loggedAt(b)||0)-(loggedAt(a)||0));
  for (const {workout} of eligible) {
    const session=new Map<string,WorkoutExercise[]>();
    for (const ex of workout.exercises) {
      const key=movementKey(ex.name);
      if(index.has(key)) continue;
      const sets=ex.sets.filter(set=>set.done);
      if(!sets.length) continue;
      const blocks=session.get(key) ?? [];
      blocks.push({...ex,sets});
      session.set(key,blocks);
    }
    for(const [key,exercises] of session) index.set(key,{date:workout.date,exercises});
  }
  return index;
}
