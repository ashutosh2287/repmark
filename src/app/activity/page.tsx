"use client";

import { saveRepmarkFile } from "@/lib/platform-services";
import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "@supabase/auth-helpers-react";
import {
  activityTotals,
  dailyStepSource,
  formatActivityTime,
  formatDistance,
  formatPace,
  type ActivityRecord,
} from "@/lib/activity";
import { useActivity } from "@/lib/use-activity";
import { localDate } from "@/lib/workout-log";

import { useWalkRecorder } from "@/lib/use-walk-recorder";
import { localRouteKey, routeStats } from "@/lib/walk";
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
  const [date, setDate] = useState(localDate);
  const [period, setPeriod] = useState("week");
  const [mode, setMode] = useState<"outdoor" | "indoor">("outdoor");
  const recorder = useWalkRecorder(userId);
  const { draft, elapsed } = recorder;
  const [showMap, setShowMap] = useState(true);
  const [keepRoute, setKeepRoute] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  function selectWalk(id: string | null) {
    const url = new URL(window.location.href);
    url.searchParams.delete("walk");
    const suffix = id ? "walk=" + encodeURIComponent(id) : "";
    url.hash = suffix;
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
    if (process.env.NODE_ENV !== "production" || !navigator.onLine || !("serviceWorker" in navigator)) return;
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
      document.getElementById("walk-editor")?.scrollIntoView({ behavior: "smooth" }),
    );
  }
  async function finish() {
    const value = await recorder.finish();
    if (!value) return;
    const stats = routeStats(value.route ?? []);
    setKeepRoute(true);
    editRecord({
      ...initialRecord(value.date),
      id: value.id,
      mode: value.mode,
      steps: value.steps,
      distance_m: value.metres === null ? null : Math.round(value.metres),
      duration_ms: Math.min(86400000, value.elapsed),
      step_source: value.steps === null ? "unknown" : "motion",
      distance_source: value.metres === null ? "unknown" : "gps",
      time_zone: value.timeZone,
      walk_details: {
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
    if (activity.save(record)) {
      if (draft?.id === record.id) void recorder.clear();
      setDate(record.activity_date);
      setManual(null);
      setNotice("Activity saved on this device. It will sync when connected.");
      if (record.scope === "walk") selectWalk(record.id);
    }
  }
  const totals = activityTotals(activity.records, date, {});
  const source = dailyStepSource(activity.records, date, {});

  const percentage = Math.min(100, ((totals.steps ?? 0) / activity.goals.steps) * 100);
  const startDate = new Date(date + "T12:00:00");
  if (period === "week") startDate.setDate(startDate.getDate() - 6);
  else if (period === "month") startDate.setDate(1);
  else startDate.setMonth(0, 1);
  const filtered = activity.records.filter(
    (row) => row.activity_date >= localDate(startDate) && row.activity_date <= date,
  );
  const rangeTotals = activityTotals(filtered);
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
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(date + "T12:00:00");
    day.setDate(day.getDate() - 6 + index);
    const key = localDate(day);
    return {
      key,
      label: day.toLocaleDateString(undefined, { weekday: "short" }),
      steps: activityTotals(activity.records, key, {}).steps,
    };
  });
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
            Track walking, steps and distance. Your gym workout history stays separate.
          </p>
        </div>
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
      <section className="gym-card space-y-4">
        <div className="flex flex-wrap justify-between gap-3 items-center">
          <h2>Daily activity</h2>
          <label className="gym-field">
            Date
            <input
              type="date"
              max={localDate()}
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
            />
          </label>
        </div>
        <div className="gym-activity-overview">
          <div
            className="gym-activity-ring"
            style={{ background: `conic-gradient(#f97316 ${percentage}%,#80808035 0)` }}
          >
            <div>
              <strong>{totals.steps?.toLocaleString() ?? "—"}</strong>
              <span>{source === "walks" ? "Recorded steps" : "Daily steps"}</span>
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <p className="gym-subtitle">Walking distance</p>
              <strong className="gym-metric">{formatDistance(totals.distance)}</strong>
            </div>
            <div>
              <p className="gym-subtitle">Walk time</p>
              <strong>{formatActivityTime(totals.duration)}</strong>
            </div>
            <p className="gym-subtitle">
              Goal {activity.goals.steps.toLocaleString()} steps · {formatDistance(activity.goals.distance_m)}
            </p>
          </div>
        </div>
        <p className="gym-subtitle">
          {source === "manual" ? "Steps entered manually." : "Steps from walks recorded in Repmark."}{" "}
          {activity.pending ? `${activity.pending} pending sync` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            className="gym-primary"
            onClick={() => document.getElementById("live-walk")?.scrollIntoView({ behavior: "smooth" })}
          >
            {draft ? "Go to walk" : "Start walk"}
          </button>
          <button className="gym-secondary" onClick={() => editRecord(initialRecord(date))}>
            Log manually
          </button>
          <button
            className="gym-secondary"
            onClick={() => editRecord({ ...initialRecord(date), scope: "daily" })}
          >
            Enter daily totals
          </button>
        </div>
      </section>
      <section id="live-walk" className="gym-card space-y-4 scroll-mt-24">
        <h2>Walking tracker</h2>
        <p className="gym-subtitle">
          {
            "Keep this page visible while recording. Locking the screen or switching apps pauses this walk. Browser motion steps are estimates."
          }
        </p>
        {recorder.status && <p role="status">{recorder.status}</p>}
        {draft ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <p className="gym-subtitle">Active time</p>
                <strong>{formatActivityTime(elapsed)}</strong>
              </div>
              <div>
                <p className="gym-subtitle">{"Estimated steps"}</p>
                <strong>{draft.steps ?? "—"}</strong>
              </div>
              <div>
                <p className="gym-subtitle">{draft.mode === "outdoor" ? "GPS distance" : "Distance"}</p>
                <strong>{draft.mode === "indoor" ? "Enter at finish" : formatDistance(draft.metres)}</strong>
              </div>
            </div>
            <p>Average pace {formatPace(elapsed, draft.metres)}</p>
            {draft.mode === "outdoor" && (
              <>
                <button className="gym-secondary" onClick={() => setShowMap(!showMap)}>
                  {showMap ? "Hide map" : "Show map"}
                </button>
                {showMap && <WalkMap route={draft.route ?? []} live={!!draft.startedAt} />}
              </>
            )}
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
                {draft.ended ? "Review walk" : "Finish walk"}
              </button>
              <button
                className="gym-secondary"
                onClick={() => {
                  if (window.confirm("Discard this unfinished walk?")) {
                    void recorder.clear();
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
            <label className="gym-field">
              Walking mode
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="outdoor">Outdoor · GPS</option>
                <option value="indoor">Indoor · steps and manual distance</option>
              </select>
            </label>
            <button
              disabled={recorder.busy}
              className="gym-primary"
              onClick={() => void recorder.start(mode)}
            >
              Begin walking
            </button>
          </>
        )}
      </section>
      {manual && (
        <section id="walk-editor" className="gym-card space-y-4 scroll-mt-24">
          <h2>{manual.scope === "daily" ? "Daily totals" : "Save walking activity"}</h2>
          <form className="space-y-3" onSubmit={saveRecord}>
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
                  Walking minutes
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
                Walk title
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
      <section className="gym-card space-y-3">
        <div className="flex gap-2 flex-wrap justify-between items-center">
          <h2>Activity history</h2>
          <label className="gym-field">
            Period
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="week">Last 7 days</option>
              <option value="month">This month</option>
              <option value="year">This year</option>
            </select>
          </label>
        </div>
        <p>
          {rangeTotals.steps?.toLocaleString() ?? "—"} steps · {formatDistance(rangeTotals.distance)} ·{" "}
          {formatActivityTime(rangeTotals.duration)}
        </p>
        <p>
          {walks.length} saved walks{longest ? " · Longest walk " + formatDistance(longest.distance_m) : ""}
        </p>
        {period === "week" && (
          <WalkStory
            title="My walking week"
            date={date}
            metrics={[
              ["Walks", String(walks.length)],
              ["Distance", formatDistance(rangeTotals.distance)],
              ["Steps", rangeTotals.steps?.toLocaleString() ?? "—"],
              ["Active time", formatActivityTime(rangeTotals.duration)],
            ]}
          />
        )}
        {filtered.length ? (
          <div className="space-y-2">
            {filtered.map((row) => (
              <article
                className="rounded-lg border border-current/15 p-3 flex flex-wrap justify-between gap-2"
                key={row.id}
              >
                <div>
                  <strong>
                    {row.activity_date} ·{" "}
                    {row.scope === "daily" ? "Daily total" : row.walk_details?.title || row.mode + " walk"}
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
                      Walk details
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
      </section>
    </div>
  );
}
