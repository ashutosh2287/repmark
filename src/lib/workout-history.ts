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
