"use client";

import Link from "next/link";
import { activityTotals,dailyStepSource,formatDistance } from "@/lib/activity";
import { useActivity } from "@/lib/use-activity";
import { useHealthSteps } from "@/lib/use-health-steps";
import { localDate } from "@/lib/workout-log";

export default function ActivityOverview({userId}:{userId:string}){
  const activity=useActivity(userId);
  const health=useHealthSteps(userId);
  const date=localDate();
  const totals=activityTotals(activity.records,date,health.steps);
  const source=dailyStepSource(activity.records,date,health.steps);
  const percent=Math.min(100,(totals.steps??0)/activity.goals.steps*100);
  return <section className="gym-card space-y-3" aria-label="Today's movement"><div className="flex flex-wrap justify-between gap-2"><div><h2>Movement today</h2><p className="gym-subtitle">{source==="manual"?"Daily steps entered manually":source==="health"?"Steps from Health Connect":"Steps recorded in Repmark"}</p></div><Link href="/activity" className="gym-secondary">View activity →</Link></div><div className="flex flex-wrap items-baseline gap-3"><strong className="gym-metric">{totals.steps?.toLocaleString()??"—"}</strong><span className="text-sm text-zinc-400">/ {activity.goals.steps.toLocaleString()} steps</span><span className="font-semibold">{formatDistance(totals.distance)}</span></div><div className="h-2 bg-zinc-800 rounded-full overflow-hidden"><div className="gym-progress-fill h-full bg-orange-500 rounded-full" style={{width:percent+"%"}}/></div>{activity.pending>0&&<p className="gym-subtitle">Waiting to sync activity</p>}</section>;
}
