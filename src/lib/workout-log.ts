import { z } from "zod";
import { exerciseCategories } from "./exercise-catalog";

export const dateSchema = z.iso.date();
const numeric = (min: number, max: number) => z.number().min(min).max(max);
const setSchema = z.object({
  id: z.uuid(),
  reps: z.number().int().min(1).max(1000).nullable(),
  loadKg: numeric(0, 1500).nullable(),
  seconds: z.number().int().min(1).max(86400).nullable(),
  done: z.boolean(),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().nonnegative().optional(),
  previousSet: z.uuid().optional(),
  dropGroup: z.uuid().optional(),
  drop: z.literal(true).optional(),
  round: z.uuid().optional(),
  warmup: z.literal(true).optional(),
  side: z.enum(["left", "right"]).optional(),
});
const exerciseSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(100),
  mode: z.enum(["weighted", "bodyweight", "timed", "weighted_timed"]),
  perSide: z.boolean().optional(),
  bodyPart: z.enum(exerciseCategories).optional(),
  sets: z.array(setSchema).min(1).max(50),
});
export const workoutSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["session", "routine"]),
  date: dateSchema,
  startedAt: z.iso.datetime().optional(),
  timeZone: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(100),
  notes: z.string().max(2000),
  durationMs: z.number().int().nonnegative().optional(),
  minutes: z.number().int().min(0).max(1440),
  exercises: z.array(exerciseSchema).min(1).max(50),
}).superRefine((entry,ctx) => {
  if (entry.exercises.some(ex => ex.sets.some(set => Boolean(set.side) !== Boolean(ex.perSide)))) {
    ctx.addIssue({code:"custom",message:"Choose a left or right side for every separately tracked set."});
  }
  if (entry.exercises.some(ex => ex.sets.some(set =>
    (entry.kind === "session" && !set.done) ||
    (tracksTime(ex.mode) ? set.seconds === null : set.reps === null)))) {
    ctx.addIssue({code:"custom",message:"Enter reps or time for each completed set."});
  }
});
export type Workout = z.infer<typeof workoutSchema>;
export type WorkoutExercise = Workout["exercises"][number];
export type WorkoutSet = WorkoutExercise["sets"][number];
export type SavedWorkout = { workout: Workout; version: number; createdAt?: string };
export const tracksTime = (mode:WorkoutExercise["mode"]) => mode === "timed" || mode === "weighted_timed";
export const tracksWeight = (mode:WorkoutExercise["mode"]) => mode === "weighted" || mode === "weighted_timed";
export function localDate(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}
