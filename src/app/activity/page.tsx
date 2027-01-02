"use client";

import { saveRepmarkFile } from "@/lib/platform-services";
import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "@supabase/auth-helpers-react";
import {
  activityTotals,

  formatActivityTime,
  formatDistance,
  formatPace,
  type ActivityRecord,
} from "@/lib/activity";
import { useActivity } from "@/lib/use-activity";

import { localDate } from "@/lib/workout-log";

import { useWalkRecorder } from "@/lib/use-walk-recorder";
import { localRouteKey, routeStats, sports, footSport, type Sport } from "@/lib/walk";
import RecorderPreview from "@/components/RecorderPreview";
import WalkMap from "@/components/WalkMap";
import WalkDetail from "@/components/WalkDetail";
import WalkStory from "@/components/WalkStory";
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

export default function ActivityPage() {
  const session = useSession();
  return session ? <Activity key={session.user.id} userId={session.user.id} /> : null;
}

function Activity({ userId }: { userId: string }) {
  const activity = useActivity(userId);
  const [preview,setPreview]=useState<Sport|null>(null);
  const [search,setSearch]=useState("");
  const [date, setDate] = useState(localDate);
  const [historyOpen,setHistoryOpen]=useState(false);
  const [period, setPeriod] = useState("week");
  const [mode, setMode] = useState<"outdoor" | "indoor">("outdoor");
  const recorder = useWalkRecorder(userId);
  const { draft, elapsed } = recorder;
  const [showMap, setShowMap] = useState(true);
  const [syncRoute,setSyncRoute]=useState(false);
  const [keepRoute, setKeepRoute] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  function selectWalk(id: string | null) {
    const url = new URL(window.location.href);
    url.searchParams.delete("walk");
    const suffix = id ? "walk=" + encodeURIComponent(id) : "";
    url.hash =
      process.env.NEXT_PUBLIC_REPMARK_NATIVE === "1" ? "/activity" + (id ? "?" + suffix : "") : suffix;
    if (id && id !== selected) history.pushState({ repmarkWalk: id }, "", url);
    else history.replaceState(null, "", url);
    setSelected(id);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const read = () => {
      const hash = location.hash.slice(1).replace(/^\/activity\??/, "");
      setSelected(new URLSearchParams(hash).get("walk") ?? new URLSearchParams(location.search).get("walk"));
    };
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("hashchange", read);
    return () => {
      window.removeEventListener("popstate", read);
      window.removeEventListener("hashchange", read);
    };
  }, []);
  const [manual, setManual] = useState<ActivityRecord | null>(null);
  const [stepLength, setStepLength] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (
      process.env.NEXT_PUBLIC_REPMARK_NATIVE === "1" ||
      process.env.NODE_ENV !== "production" ||
      !navigator.onLine ||
      !("serviceWorker" in navigator)
    )
      return;
    const warm = () => {
      if (navigator.serviceWorker.controller)
        void fetch("/activity", {
          headers: { Accept: "text/html", "X-Repmark-Warm-Shell": "1" },
          cache: "no-cache",
        }).catch(() => undefined);
    };
    if (navigator.serviceWorker.controller) warm();
    else navigator.serviceWorker.addEventListener("controllerchange", warm, { once: true });
    return () => navigator.serviceWorker.removeEventListener("controllerchange", warm);
  }, []);

  function editRecord(record: ActivityRecord) {
    setManual(record);
    requestAnimationFrame(() =>
      document.getElementById("walk-editor")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth" }),
    );
  }
  async function finish() {
    const value = await recorder.finish();
    if (!value) return;
    const stats = routeStats(value.route ?? [],value.sport);
    setSyncRoute(false);
    setKeepRoute(true);
    editRecord({
      ...initialRecord(value.date),
      id: value.id,
      mode: value.mode,
      steps: footSport(value.sport) ? value.steps : null,
      distance_m: value.metres === null ? null : Math.round(value.metres),
      duration_ms: Math.min(86400000, value.elapsed),
      step_source: value.steps === null ? "unknown" : "motion",
      distance_source: value.metres === null ? "unknown" : "gps",
      time_zone: value.timeZone,
      walk_details: {
        sport: value.sport ?? "Walk",
        started: value.began,
        sensor: value.sensor,
        elapsedMs: value.began
          ? Math.max(value.elapsed, (value.ended ?? Date.now()) - value.began)
          : undefined,
        movingMs: stats.metres ? stats.movingMs : undefined,
        splits: stats.splits,
      },
    });
  }
  function saveRecord(event: FormEvent) {
    event.preventDefault();
    if (!manual) return;
    if (manual.steps === null && manual.distance_m === null && manual.duration_ms === 0) {
      setNotice("Enter steps, distance or walking time.");
      return;
    }
    const existing =
      manual.scope === "daily"
        ? activity.records.find((row) => row.scope === "daily" && row.activity_date === manual.activity_date)
        : undefined;
    const record = existing ? { ...manual, id: existing.id, version: existing.version } : manual;
    if (draft?.id === record.id && keepRoute && draft.route?.length) {
      try {
        localStorage.setItem(localRouteKey(userId, record.id), JSON.stringify(draft.route));
      } catch {
        setNotice(
          "Device storage is full. Free space or deselect Save private route to keep only the summary.",
        );
        return;
      }
    }
    const saved = draft?.id===record.id && syncRoute && keepRoute && draft.route?.length
      ? {...record, walk_details:{...record.walk_details,sharedRoute:draft.route}}
      : record;
    if (activity.save(saved)) {
      if (draft?.id === record.id) void recorder.clear();
      setPreview(null);
      setDate(localDate());
      setManual(null);
      setNotice("Activity saved on this device. It will sync when connected.");
      if (record.scope === "walk") selectWalk(record.id);
    }
  }

  const startDate = new Date(date + "T12:00:00");
  if (period === "week") startDate.setDate(startDate.getDate() - 6);
  else if (period === "month") startDate.setDate(1);
  else if(period==="year") startDate.setMonth(0, 1);
  const filtered = activity.records.filter(
    (row) => (period==="all" || row.activity_date >= localDate(startDate)) && row.activity_date <= date,
  );
  const rangeTotals = activityTotals(filtered.filter(r=>r.scope==="walk"));
  function exportActivity() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            format: "repmark-activity-v1",
            exportedAt: new Date().toISOString(),
            goals: activity.goals,
            records: activity.records.map((row) => ({
              ...row,
              walk_details: row.walk_details ? { ...row.walk_details, sharedRoute: undefined } : undefined,
            })),
            pending: activity.pending,
            draft: draft
              ? { id: draft.id, mode: draft.mode, steps: draft.steps, metres: draft.metres, elapsed }
              : null,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    void saveRepmarkFile(blob, `repmark-activity-${localDate()}.json`).catch(() =>
      setNotice("Could not export activity. Try again."),
    );
  }
  const detail = selected
    ? activity.records.find((row) => row.id === selected && row.scope === "walk")
    : null;
  if (selected && !manual) {
    if (!detail)
      return (
        <section className="gym-card">
          <p>{activity.loading ? "Loading walk…" : "Walk unavailable on this account or device."}</p>
          <button className="gym-secondary" onClick={() => selectWalk(null)}>
            Back to Activity
          </button>
        </section>
      );
    return (
      <div className="space-y-3">
        {activity.error && (
          <p role="alert" className="gym-error">
            {activity.error}{" "}
            <button className="gym-secondary" onClick={() => void activity.sync()}>
              Retry sync
            </button>
          </p>
        )}
        {activity.pending > 0 && <p role="status">Saved on this device · {activity.pending} pending sync</p>}
        <WalkDetail
          key={detail.id}
          record={detail}
          records={activity.records}
          user={userId}
          back={() => selectWalk(null)}
          edit={() => editRecord(detail)}
          save={activity.save}
        />
      </div>
    );
  }
  const walks = filtered.filter((r) => r.scope === "walk");
  const longest = walks.filter((r) => r.distance_m !== null).sort((a, b) => b.distance_m! - a.distance_m!)[0];
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="gym-title">Activity</h1>
          <p className="gym-subtitle">
            Record an activity or revisit a saved route.
          </p>
        </div>
        {draft && !manual && <button className="gym-primary" onClick={()=>{requestAnimationFrame(()=>document.getElementById("live-walk")?.focus());}}>Return to recording</button>}
        <button type="button" className="gym-secondary" onClick={exportActivity}>
          Export activity
        </button>
      </header>
      {activity.error && (
        <div className="gym-error" role="alert">
          {activity.error}{" "}
          <button className="gym-secondary" onClick={() => void activity.sync()}>
            Retry sync
          </button>
          {activity.pending > 0 && (
            <button
              className="gym-secondary"
              onClick={() => {
                if (window.confirm("Discard unsynced activity changes and reload your saved cloud records?"))
                  activity.discardPending();
              }}
            >
              Discard pending changes
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className="gym-card" role="status">
          {notice}
        </div>
      )}
      {activity.detailsWaiting > 0 && (
        <p role="status">
          Walk summaries synced. Additional walk details are saved here until the server supports them.
        </p>
      )}
      {!draft && !preview && !manual && <section className="gym-card space-y-3" aria-label="Choose an activity">
        {(["Run","Walk"] as const).map(sport=><div key={sport} className="flex items-center justify-between gap-3 border-b border-current/15 pb-3">
          <button className="text-lg font-semibold py-2" onClick={()=>setPreview(sport)}>{sport} ›</button>
          <button className="gym-primary" disabled={recorder.busy} onClick={()=>{setPreview(sport);void recorder.start("outdoor",sport);}}>Start {sport.toLowerCase()}</button>
        </div>)}
        <details><summary>More sports</summary><label className="gym-field">Search sports<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <div className="flex flex-wrap gap-2 py-2">{sports.filter(s=>s.toLowerCase().includes(search.toLowerCase())).map(s=><button key={s} className="gym-secondary" onClick={()=>setPreview(s)}>{s}</button>)}</div></details>
        <button className="gym-secondary" onClick={()=>editRecord(initialRecord(date))}>Log manually</button>
      </section>}
      {(preview || draft) && !manual && <section id="live-walk" tabIndex={-1} className="gym-card space-y-4 scroll-mt-24">
        <h2>{draft?.sport ?? preview ?? "Walk"}</h2>
        <p className="gym-subtitle">
          {recorder.native
            ? "Start here to record with the screen locked. Android uses your phone’s step sensor and outdoor GPS when available."
            : "Keep this page visible while recording. Locking the screen or switching apps pauses this walk. Browser motion steps are estimates."}
        </p>
        {recorder.status && <p role="status">{recorder.status}</p>}
        {draft ? (
          <>
            {draft.mode === "outdoor" && (
              <>
                <button className="gym-secondary" onClick={() => setShowMap(!showMap)}>
                  {showMap ? "Hide map" : "Show map"}
                </button>
                {showMap && <WalkMap route={draft.route ?? []} live={!!draft.startedAt} />}
              </>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <p className="gym-subtitle">Active time</p>
                <strong>{formatActivityTime(elapsed)}</strong>
              </div>
              <div>
                <p className="gym-subtitle">
                  {draft.native && draft.sensor !== "motion" ? "Sensor steps" : "Estimated steps"}
                </p>
                <strong>{draft.steps ?? "—"}</strong>
              </div>
              <div>
                <p className="gym-subtitle">{draft.mode === "outdoor" ? "GPS distance" : "Distance"}</p>
                <strong>{draft.mode === "indoor" ? "Enter at finish" : formatDistance(draft.metres)}</strong>
              </div>
            </div>
            <p>{draft.sport==="Run" || draft.sport==="Trail run" ? "Average pace "+formatPace(elapsed,draft.metres) : "Average speed "+(elapsed && draft.metres!=null?(draft.metres*3600/elapsed).toFixed(1)+" km/h":"—")}</p>
            <fieldset disabled={recorder.busy} className="flex flex-wrap gap-2">
              {!draft.ended &&
                (draft.startedAt ? (
                  <button className="gym-secondary" onClick={() => void recorder.pause()}>
                    Pause
                  </button>
                ) : (
                  <button className="gym-primary" onClick={() => void recorder.start(draft.mode)}>
                    Resume
                  </button>
                ))}
              <button className="gym-primary" onClick={() => void finish()}>
                {draft.ended ? "Review activity" : "Finish activity"}
              </button>
              <button
                className="gym-secondary"
                onClick={() => {
                  if (window.confirm("Discard this unfinished walk?")) {
                    void recorder.clear();
                    setPreview(null);
                    setManual(null);
                  }
                }}
              >
                Discard
              </button>
            </fieldset>
          </>
        ) : (
          <>
            {mode==="outdoor" && <RecorderPreview/>}
            <label className="gym-field">
              Recording mode
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="outdoor">Outdoor · GPS</option>
                <option value="indoor">Indoor · steps and manual distance</option>
              </select>
            </label>
            <button
              disabled={recorder.busy}
              className="gym-primary"
              onClick={() => void recorder.start(mode,preview ?? "Walk")}
            >
              Start {preview?.toLowerCase()}
            </button> <button className="gym-secondary" onClick={()=>setPreview(null)}>Back to sports</button>
          </>
        )}
      </section>}
      {manual && (
        <section id="walk-editor" className="gym-card space-y-4 scroll-mt-24">
          <h2>{manual.scope === "daily" ? "Daily totals" : "Save activity"}</h2>
          <form className="space-y-3" onSubmit={saveRecord}>
            {manual.scope==="walk" && <label className="gym-field">Sport<select aria-label="Sport" value={manual.walk_details?.sport??"Walk"} onChange={e=>setManual({...manual,walk_details:{...manual.walk_details,sport:e.target.value as Sport}})}>{sports.map(s=><option key={s}>{s}</option>)}</select></label>}
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="gym-field">
                Activity date
                <input
                  required
                  type="date"
                  max={localDate()}
                  value={manual.activity_date}
                  onChange={(e) => setManual({ ...manual, activity_date: e.target.value })}
                />
              </label>
              <label className="gym-field">
                Steps
                <input
                  type="number"
                  min="0"
                  max="200000"
                  step="1"
                  inputMode="numeric"
                  value={manual.steps ?? ""}
                  onChange={(e) =>
                    setManual({
                      ...manual,
                      steps: e.target.value === "" ? null : Number(e.target.value),
                      step_source: e.target.value === "" ? "unknown" : "manual",
                    })
                  }
                />
              </label>
              <label className="gym-field">
                Distance (km)
                <input
                  type="number"
                  min="0"
                  max="500"
                  step="0.001"
                  inputMode="decimal"
                  value={manual.distance_m === null ? "" : manual.distance_m / 1000}
                  onChange={(e) =>
                    setManual({
                      ...manual,
                      distance_m: e.target.value === "" ? null : Math.round(Number(e.target.value) * 1000),
                      distance_source: e.target.value === "" ? "unknown" : "manual",
                    })
                  }
                />
              </label>
              {manual.scope === "walk" && (
                <label className="gym-field">
                  Activity minutes
                  <input
                    type="number"
                    min="0"
                    max="1440"
                    step="0.01"
                    value={Math.round(manual.duration_ms / 600) / 100}
                    onChange={(e) =>
                      setManual({ ...manual, duration_ms: Math.round(Number(e.target.value) * 60000) })
                    }
                  />
                </label>
              )}
            </div>
            {manual.mode === "indoor" && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="gym-field">
                  Measured step length (cm)
                  <input
                    type="number"
                    min="20"
                    max="150"
                    step="0.1"
                    value={stepLength}
                    onChange={(e) => setStepLength(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="gym-secondary"
                  disabled={manual.steps === null || Number(stepLength) < 20 || Number(stepLength) > 150}
                  onClick={() =>
                    setManual({
                      ...manual,
                      distance_m: Math.round(((manual.steps ?? 0) * Number(stepLength)) / 100),
                      distance_source: "estimated",
                    })
                  }
                >
                  Estimate distance
                </button>
              </div>
            )}
            {manual.scope === "walk" && (
              <label className="gym-field">
                Activity title
                <input
                  maxLength={80}
                  value={manual.walk_details?.title ?? ""}
                  onChange={(e) =>
                    setManual({ ...manual, walk_details: { ...manual.walk_details, title: e.target.value } })
                  }
                />
              </label>
            )}
            {draft?.id === manual.id && !!draft.route?.length && (
              <label className="flex gap-2">
                <input type="checkbox" checked={keepRoute} onChange={(e) => setKeepRoute(e.target.checked)} />{" "}
                Save private route on this device
              </label>
            )}
            {draft?.id===manual.id && keepRoute && !!draft.route?.length && <label className="flex gap-2">
              <input type="checkbox" checked={syncRoute} onChange={e=>setSyncRoute(e.target.checked)}/>Sync private route to my account
            </label>}
            <label className="gym-field">
              Notes
              <textarea
                maxLength={1000}
                value={manual.notes}
                onChange={(e) => setManual({ ...manual, notes: e.target.value })}
              />
            </label>
            <p className="gym-subtitle">
              Leave an unknown measurement blank. Daily totals include any walks already recorded for that
              date.
            </p>
            <button className="gym-primary">Save activity</button>{" "}
            <button type="button" className="gym-secondary" onClick={() => setManual(null)}>
              Cancel
            </button>
          </form>
        </section>
      )}
      {!draft && !preview && !manual && <section className="gym-card space-y-3">
        <div className="flex gap-2 flex-wrap justify-between items-center"><h2>{historyOpen?"Activity history":"Recent activities"}</h2><button className="gym-secondary" onClick={()=>setHistoryOpen(!historyOpen)}>{historyOpen?"Show recent":"View history"}</button></div>
        {historyOpen && <><div className="flex gap-2 flex-wrap justify-between items-center">

          <label className="gym-field">
            Period
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="week">Last 7 days</option>
              <option value="month">This month</option>
              <option value="year">This year</option><option value="all">All time</option>
            </select>
          </label>
        </div>
        <p>
          {rangeTotals.steps?.toLocaleString() ?? "—"} steps · {formatDistance(rangeTotals.distance)} ·{" "}
          {formatActivityTime(rangeTotals.duration)}
        </p>
        <p>
          {walks.length} saved activities{longest ? " · Longest activity " + formatDistance(longest.distance_m) : ""}
        </p>
        {period === "week" && (
          <WalkStory
            title="My activity week"
            date={date}
            metrics={[
              ["Activities", String(walks.length)],
              ["Distance", formatDistance(rangeTotals.distance)],
              ["Steps", rangeTotals.steps?.toLocaleString() ?? "—"],
              ["Active time", formatActivityTime(rangeTotals.duration)],
            ]}
          />
        )}
        </>}
        {(historyOpen?walks:activity.records.filter(r=>r.scope==="walk")).length ? (
          <div className="space-y-2">
            {(historyOpen?walks:activity.records.filter(r=>r.scope==="walk").slice(0,3)).map((row) => (
              <article
                className="rounded-lg border border-current/15 p-3 flex flex-wrap justify-between gap-2"
                key={row.id}
              >
                <div>
                  <strong>
                    {row.activity_date} ·{" "}
                    {row.scope === "daily" ? "Daily total" : row.walk_details?.title || row.walk_details?.sport || "Walk"}
                  </strong>
                  <p className="gym-subtitle">
                    {row.steps ?? "—"} steps · {formatDistance(row.distance_m)} ·{" "}
                    {formatActivityTime(row.duration_ms)}
                  </p>
                  <p className="gym-subtitle">
                    Steps: {row.step_source} · Distance: {row.distance_source}
                    {row.notes ? " · " + row.notes : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.scope === "walk" && (
                    <button className="gym-secondary" onClick={() => selectWalk(row.id)}>
                      Activity details
                    </button>
                  )}
                  <button className="gym-secondary" onClick={() => editRecord(row)}>
                    Edit
                  </button>
                  <button
                    className="gym-secondary"
                    onClick={() => {
                      if (
                        window.confirm("Delete this activity and its saved route?") &&
                        activity.save(row, true)
                      )
                        localStorage.removeItem(localRouteKey(userId, row.id));
                    }}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="gym-subtitle">No activity logged for this period.</p>
        )}
      </section>}
    </div>
  );
}
