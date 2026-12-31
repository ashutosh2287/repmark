"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { localDate } from "@/lib/workout-log";
import { openWorkoutFromVisit } from "@/lib/workout-storage";
import { workoutStorageChanged, useWorkoutPresence } from "@/lib/use-workout-presence";
import { useGymAttendance } from "@/lib/use-gym-attendance";

type Attendance = Omit<ReturnType<typeof useGymAttendance>, "mark"> & {
  mark(day: string): Promise<boolean>;
  workoutStartError: string;
  checkedInWorkout: string | null;
};
const AttendanceContext = createContext<Attendance | null>(null);

export default function AttendanceProvider({userId,children}: {userId?:string;children:ReactNode}) {
  useWorkoutPresence(userId);
  const attendance = useGymAttendance(userId);
  const router = useRouter();
  const starting = useRef(false);
  const [workoutStartError,setWorkoutStartError] = useState("");
  const [checkedInWorkout,setCheckedInWorkout] = useState<string | null>(null);
  useEffect(() => {
    if (!checkedInWorkout) return;
    const timeout = window.setTimeout(() => setCheckedInWorkout(null), 4500);
    return () => window.clearTimeout(timeout);
  }, [checkedInWorkout]);
  async function mark(day:string) {
    attendance.mark(day);
    if (!userId || day !== localDate() || starting.current) return false;
    starting.current = true;
    setWorkoutStartError("");
    try {
      const {draft} = await openWorkoutFromVisit(userId);
      setCheckedInWorkout(draft?.workout.id ?? null);
      window.dispatchEvent(new Event("repmark-visit-confirmed"));
      window.dispatchEvent(new Event(workoutStorageChanged));
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel("repmark-workout:" + userId);
        channel.postMessage("changed");
        channel.close();
      }
      router.push("/workouts");
      return true;
    } catch {
      setWorkoutStartError("Visit marked. Open Workout Log and tap Start workout to try again.");
      return false;
    } finally {
      starting.current = false;
    }
  }
  return <AttendanceContext.Provider value={{...attendance,mark,workoutStartError,checkedInWorkout}}>{children}</AttendanceContext.Provider>;
}

export function useAttendance() {
  const attendance = useContext(AttendanceContext);
  if (!attendance) throw new Error("Attendance must be read inside the workspace.");
  return attendance;
}

export function AttendanceSyncStatus() {
  const {pending,busy,error,storageError,sync,workoutStartError} = useAttendance();
  if (!pending && !error && !storageError && !workoutStartError) return null;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <p role="status">{storageError || error || (pending ? (busy ? "Syncing attendance…" : "Attendance changes pending sync.") : null)}</p>
    {workoutStartError && <p role="status">{workoutStartError}</p>}
    {!busy && (pending>0 || !!error || !!storageError) && <button type="button" className="gym-secondary" onClick={()=>void sync()}>Sync attendance</button>}
  </div>;
}
