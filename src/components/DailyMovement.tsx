"use client";
import {useState} from "react";
import {activityTotals, dailyStepSource, formatDistance, type ActivityRecord} from "@/lib/activity";
import {useActivity} from "@/lib/use-activity";
import {useHealthSteps} from "@/lib/use-health-steps";
import {localDate} from "@/lib/workout-log";
const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const initialRecord = (date: string): ActivityRecord => ({
  id: crypto.randomUUID(),
  activity_date: date,
  scope: "walk",
  steps: null,
  distance_m: null,
  duration_ms: 0,
  mode: "manual",
  step_source: "unknown",
  distance_source: "unknown",
  notes: "",
  time_zone: timezone(),
  version: 0,
});

export default function DailyMovement({userId}:{userId:string}) {
  const activity=useActivity(userId), health=useHealthSteps(userId);
  const [date,setDate]=useState(localDate), [period,setPeriod]=useState("Today");
  const [message,setMessage]=useState("");
  const start=new Date(date+"T12:00:00");
  if(period==="Week") start.setDate(start.getDate()-6);
  if(period==="Month") start.setDate(1);
  const from=localDate(start);
  const records=activity.records.filter(r=>r.activity_date>=from && r.activity_date<=date);
  const healthRange=Object.fromEntries(Object.entries(health.steps).filter(([d])=>d>=from && d<=date));
  const totals=activityTotals(records,undefined,healthRange);
  function distance(sports:string[]) {
    const measured=records.filter(r=>r.scope==="walk" && sports.includes(r.walk_details?.sport??"Walk") && r.distance_m!==null);
    return formatDistance(measured.length?measured.reduce((n,r)=>n+(r.distance_m??0),0):null);
  }
  const daily=records.find(r=>r.activity_date===date && r.scope==="daily");
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(date + "T12:00:00");
    day.setDate(day.getDate() - 6 + index);
    const key = localDate(day);
    return {
      key,
      label: day.toLocaleDateString(undefined, { weekday: "short" }),
      steps: activityTotals(activity.records, key, health.steps).steps,
    };
  });
  return <div className="space-y-4"><section className="gym-card space-y-3"><h2>Daily movement</h2>
  <div className="flex flex-wrap gap-2"><label className="gym-field">Period<select value={period} onChange={e=>setPeriod(e.target.value)}>{["Today","Week","Month"].map(p=><option key={p}>{p}</option>)}</select></label>
  <label className="gym-field">Through date<input type="date" max={localDate()} value={date} onChange={e=>e.target.value && setDate(e.target.value)}/></label></div>
  <p><strong>{totals.steps?.toLocaleString()??"—"}</strong> steps</p>
  {period==="Today" && <p className="gym-subtitle">Step source: {{manual:"Manual entry",health:"Health Connect",walks:"Recorded sessions"}[dailyStepSource(records,date,health.steps)]}</p>}
  <p>Recorded walking · {distance(["Walk"])}</p><p>Recorded running · {distance(["Run","Trail run"])}</p><p>Recorded hiking · {distance(["Hike"])}</p>
  <details><summary>Enter daily totals</summary><form key={date+"-"+daily?.version} className="space-y-2" onSubmit={e=>{
    e.preventDefault();const data=new FormData(e.currentTarget);
    const steps=data.get("steps"),km=data.get("km");
    if(!steps && !km){setMessage("Enter steps or distance.");return;}
    const record=daily??{...initialRecord(date),scope:"daily" as const};
    if(activity.save({...record,steps:steps?Number(steps):null,distance_m:km?Math.round(Number(km)*1000):null,step_source:steps?"manual":"unknown",distance_source:km?"manual":"unknown"}))setMessage("Daily totals saved.");
  }}><label className="gym-field">Daily steps<input name="steps" type="number" min="0" max="200000" defaultValue={daily?.steps??""}/></label><label className="gym-field">Daily distance (km)<input name="km" type="number" step=".001" min="0" max="500" defaultValue={daily?.distance_m==null?"":daily.distance_m/1000}/></label><button className="gym-primary">Save daily totals</button></form>{daily && <button type="button" className="gym-secondary" onClick={()=>{if(confirm("Delete these manual daily totals?"))activity.save(daily,true);}}>Delete daily totals</button>}</details>
  {message && <p role="status">{message}</p>}{activity.error && <p role="alert">{activity.error}</p>}</section>
      {health.native && (
        <section className="gym-card space-y-3" aria-label="Health Connect">
          <h2>Health Connect</h2>
          {health.enabled && health.status?.granted && health.lastRead && <p>Last refreshed {new Date(health.lastRead).toLocaleTimeString()}</p>}
          {health.status?.available === false ? (
            <p className="gym-subtitle">
              Automatic step import is available on Android 14 and newer with Health Connect.
            </p>
          ) : (
            <>
              <p className="gym-subtitle">
                Android can count steps while Repmark is closed. Step totals refresh when you return and stay
                on this device.
              </p>
              {health.status?.available && !health.status.phoneCounting && (
                <p className="gym-subtitle">
                  Connect a step source in Health Connect or update Android to enable built-in counting.
                </p>
              )}
              {health.enabled && health.status?.granted && (
                <p role="status" className="gym-subtitle">
                  {Object.keys(health.steps).length
                    ? "Health Connect is connected. Recent step totals are included here."
                    : "Health Connect is connected. Step totals will appear once Android records them."}
                </p>
              )}
              {health.error && (
                <p role="alert" className="gym-error">
                  {health.error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {health.status?.available && (!health.enabled || !health.status.granted) && (
                  <button
                    type="button"
                    className="gym-primary"
                    disabled={health.busy}
                    onClick={() => void health.connect()}
                  >
                    {health.busy ? "Connecting…" : "Connect Health Connect"}
                  </button>
                )}
                {health.enabled && health.status?.granted && (
                  <button type="button" className="gym-secondary" onClick={() => void health.refresh()}>
                    Refresh step totals
                  </button>
                )}
                {health.status?.available && (
                  <button type="button" className="gym-secondary" onClick={() => void health.openSettings()}>
                    Manage Android access
                  </button>
                )}
                {health.enabled && (
                  <button type="button" className="gym-secondary" onClick={health.disconnect}>
                    Stop importing steps
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      )}
      <section className="gym-card space-y-3">
        <h2>Activity goals</h2>
        <form
          key={JSON.stringify(activity.goals)}
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            activity.saveGoals({
              steps: Number(data.get("steps")),
              distance_m: Math.round(Number(data.get("distance")) * 1000),
            });
          }}
        >
          <label className="gym-field">
            Daily step goal
            <input
              name="steps"
              type="number"
              min="1"
              max="200000"
              required
              defaultValue={activity.goals.steps}
            />
          </label>
          <label className="gym-field">
            Distance goal (km)
            <input
              name="distance"
              type="number"
              min="0.001"
              max="500"
              step="0.001"
              required
              defaultValue={activity.goals.distance_m / 1000}
            />
          </label>
          <button className="gym-primary">Save goals</button>
        </form>
      </section>
      <section className="gym-card space-y-3">
        <h2>Last seven days</h2>
        <div className="gym-activity-trend">
          {days.map((day) => (
            <div key={day.key}>
              <span>{day.steps?.toLocaleString() ?? "—"}</span>
              <i
                style={{
                  height:
                    Math.max(
                      3,
                      Math.min(
                        100,
                        ((day.steps ?? 0) /
                          Math.max(activity.goals.steps, ...days.map((d) => d.steps ?? 0))) *
                          100,
                      ),
                    ) + "%",
                }}
              />
              <span>{day.label}</span>
            </div>
          ))}
        </div>
      </section>
  </div>;
}
