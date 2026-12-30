"use client";
import { useMemo, useState } from "react";
import { formatActivityTime, formatDistance, formatPace, type ActivityRecord } from "@/lib/activity";
import { localRouteKey, readRoute } from "@/lib/walk";
import { similarRoute } from "@/lib/walk-map";
import WalkMap from "./WalkMap";
import WalkStory from "./WalkStory";

export default function WalkDetail({
  record,
  records,
  user,
  back,
  edit,
  save,
}: {
  record: ActivityRecord;
  records: ActivityRecord[];
  user: string;
  back: () => void;
  edit: () => void;
  save: (record: ActivityRecord) => boolean;
}) {
  const d = record.walk_details;
  const route = useMemo(
    () => d?.sharedRoute ?? readRoute(user, record.id),
    [user, record.id, d?.sharedRoute],
  );
  const others = records.filter((r) => r.scope === "walk" && r.id !== record.id);
  const [compare, setCompare] = useState("");
  const [finding, setFinding] = useState("");
  const [message, setMessage] = useState("");
  const other = others.find((r) => r.id === compare);
  const title = d?.title || d?.sport || "Walk";
  const metrics: [string, string][] = [
    ["Distance", formatDistance(record.distance_m)],
    ["Active time", formatActivityTime(record.duration_ms)],
    ["Steps", record.steps?.toLocaleString() ?? "—"],
    ["Average pace", formatPace(record.duration_ms, record.distance_m)],
  ];
  function match() {
    const found = others.find((r) =>
      similarRoute(route, r.walk_details?.sharedRoute ?? readRoute(user, r.id)),
    );
    if (found) setCompare(found.id);
    setFinding(
      found
        ? "Similar recorded path selected."
        : "No similar continuous GPS route found in your saved walks.",
    );
  }
  function toggleSync() {
    const next = { ...d };
    if (next.sharedRoute) {
      try {
        localStorage.setItem(localRouteKey(user, record.id), JSON.stringify(route));
      } catch {
        setMessage(
          "Device storage is full. Free space to keep a local copy before removing the cloud route.",
        );
        return;
      }
      delete next.sharedRoute;
    } else next.sharedRoute = route;
    if (save({ ...record, walk_details: next }))
      setMessage(next.sharedRoute ? "Private account route queued for sync." : "Cloud route removal queued.");
  }
  return (
    <section className="gym-card space-y-4 wrap-anywhere">
      <button className="gym-secondary" onClick={back}>
        ← Activity history
      </button>
      <header>
        <p className="gym-subtitle">
          {record.activity_date} · {d?.sport ?? "Walk"} · {record.mode}
        </p>
        <h1 className="gym-title">{title}</h1>
      </header>
      <div className="grid grid-cols-2 gap-4">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <p className="gym-subtitle">{label}</p>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p className="gym-subtitle">
        Steps from{" "}
        {record.step_source === "motion"
          ? d?.sensor === "counter"
            ? "Android step counter"
            : d?.sensor === "detector"
              ? "Android step detector"
              : "motion sensor"
          : record.step_source}{" "}
        · Distance from {record.distance_source}
      </p>
      {!!d && (
        <p>
          Elapsed {d.elapsedMs != null ? formatActivityTime(d.elapsedMs) : "—"} · GPS moving time{" "}
          {d.movingMs != null ? formatActivityTime(d.movingMs) : "—"}
        </p>
      )}
      {record.notes && <p>{record.notes}</p>}
      <button className="gym-secondary" onClick={edit}>
        Edit activity
      </button>
      {record.mode === "outdoor" && (
        <>
          <h2>Route</h2>
          <WalkMap route={route} />
          {!!route.length && (
            <>
              <p className="gym-subtitle">
                {d?.sharedRoute ? "Account route sync selected." : "Precise route stored on this device."}
              </p>
              <button className="gym-secondary" onClick={toggleSync}>
                {d?.sharedRoute ? "Remove route from cloud" : "Sync route to my account"}
              </button>
              <p role="status">{message}</p>
            </>
          )}
        </>
      )}
      {!!d?.splits?.length && (
        <>
          <h2>Kilometre splits</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th>Split</th>
                  <th>Distance</th>
                  <th>Time</th>
                  <th>Moving pace</th>
                </tr>
              </thead>
              <tbody>
                {d.splits.map((s, i) => (
                  <tr key={i}>
                    <td>
                      {i + 1}
                      {s.metres < 1000 ? " · partial" : ""}
                    </td>
                    <td>{formatDistance(s.metres)}</td>
                    <td>{formatActivityTime(s.ms)}</td>
                    <td>{formatPace(s.ms, s.metres)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!!others.length && (
        <>
          <label className="gym-field">
            Compare activities
            <select value={compare} onChange={(e) => setCompare(e.target.value)}>
              <option value="">Choose another activity</option>
              {others.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.activity_date} · {r.walk_details?.title || r.walk_details?.sport || "Walk"} ·{" "}
                  {formatDistance(r.distance_m)}
                </option>
              ))}
            </select>
          </label>
          {route.length > 2 && (
            <button className="gym-secondary" onClick={match}>
              Find a similar route
            </button>
          )}
          {finding && <p role="status">{finding}</p>}
          {other && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>Walk</th>
                    <th>Distance</th>
                    <th>Active time</th>
                    <th>Pace</th>
                  </tr>
                </thead>
                <tbody>
                  {[record, other].map((r) => (
                    <tr key={r.id}>
                      <th>{r.activity_date}</th>
                      <td>{formatDistance(r.distance_m)}</td>
                      <td>{formatActivityTime(r.duration_ms)}</td>
                      <td>{formatPace(r.duration_ms, r.distance_m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <WalkStory title={title} date={record.activity_date} metrics={metrics} route={route} />
    </section>
  );
}
