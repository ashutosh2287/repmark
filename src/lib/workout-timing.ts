import type { Workout, WorkoutExercise, WorkoutSet } from "./workout-log";
import type { Timer, WorkoutDraft } from "./workout-storage";

export function elapsed(timer: Timer, now: number) {
  return timer.accumulated + (timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince));
}

export function pause(timer: Timer, now: number): Timer {
  return { accumulated: elapsed(timer, now), runningSince: null };
}

export function formatTime(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return (hours ? hours + ":" + String(minutes).padStart(2, "0") : minutes) + ":" + String(seconds % 60).padStart(2, "0");
}

export function workoutDuration(workout: Workout) {
  return workout.durationMs === undefined ? workout.minutes + " min" : formatTime(workout.durationMs);
}

export function repeatSet(set: WorkoutSet): WorkoutSet {
  return { id: crypto.randomUUID(), reps: set.reps, seconds: set.seconds, loadKg: set.loadKg,
    dropGroup:set.dropGroup, drop:set.drop, round:set.round, side: set.side, warmup: set.warmup, done: false };
}

export function exerciseTimes(exercise: WorkoutExercise) {
  const sets = exercise.sets.filter(set => set.done);
  const rests = new Map<string, number>();
  let lifting = 0, full = 0, rest = 0;
  for (const set of sets) {
    if (set.startMs === undefined || set.endMs === undefined) continue;
    const duration = Math.max(0, set.endMs - set.startMs);
    full += duration;
    if (!set.warmup) lifting += duration;
    const previous = sets.find(row => row.id === set.previousSet);
    if (previous?.endMs === undefined) continue;
    const gap = Math.max(0, set.startMs - previous.endMs);
    full += gap;
    if (!previous.warmup && !set.warmup && !set.drop && !(set.round && set.round===previous.round)) {
      rests.set(set.id, gap);
      rest += gap;
    }
  }
  return { lifting, rest, full, rests, partial: sets.some(set => set.startMs === undefined || set.endMs === undefined) };
}

export type WorkoutPresence = { id: string; runningSince: number; at: number };

export function pauseAfterAbsence(draft: WorkoutDraft, presence: WorkoutPresence | undefined, now: number) {
  const timer = draft.timer;
  if (!timer || timer.runningSince === null || draft.shelved || !presence ||
      presence.id !== draft.workout.id || presence.runningSince !== timer.runningSince ||
      !Number.isFinite(presence.at) || presence.at < timer.runningSince || now - presence.at < 300000) return draft;
  return {...draft, timer: pause(timer, presence.at), autoPaused: true as const};
}
