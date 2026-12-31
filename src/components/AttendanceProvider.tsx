"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useWorkoutPresence } from "@/lib/use-workout-presence";
import { useGymAttendance } from "@/lib/use-gym-attendance";

const AttendanceContext = createContext<ReturnType<typeof useGymAttendance> | null>(null);

export default function AttendanceProvider({userId,children}: {userId?:string;children:ReactNode}) {
  useWorkoutPresence(userId);
  const attendance = useGymAttendance(userId);
  return <AttendanceContext.Provider value={attendance}>{children}</AttendanceContext.Provider>;
}

export function useAttendance() {
  const attendance = useContext(AttendanceContext);
  if (!attendance) throw new Error("Attendance must be read inside the workspace.");
  return attendance;
}

export function AttendanceSyncStatus() {
  const {pending,busy,error,storageError,sync} = useAttendance();
  if (!pending && !error && !storageError) return null;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <p role="status">{storageError || error || (busy ? "Syncing attendance…" : "Attendance changes pending sync.")}</p>
    {!busy && <button type="button" className="gym-secondary" onClick={()=>void sync()}>Sync attendance</button>}
  </div>;
}
