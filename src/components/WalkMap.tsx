"use client";
import { useMemo, useState } from "react";
import { mapFrame } from "@/lib/walk-map";
import type { RoutePoint } from "@/lib/walk";

export default function WalkMap({ route, live = false }: { route: RoutePoint[]; live?: boolean }) {
  const [follow, setFollow] = useState(live);
  const [zoom, setZoom] = useState(0);
  const [streets, setStreets] = useState(false);
  const [tileError, setTileError] = useState(false);
  const frame = useMemo(
    () => (route.length ? mapFrame(route, 480, 260, follow, zoom) : null),
    [route, follow, zoom],
  );
  if (!frame)
    return (
      <p className="gym-subtitle">
        {live ? "Waiting for the first accurate GPS position." : "No GPS route available for this walk."}
      </p>
    );
  const last = frame.points.at(-1)!;
  return (
    <div className="space-y-2">
      <svg
        viewBox="0 0 480 260"
        className="w-full rounded-lg"
        role="img"
        aria-label={
          live ? "Live walking route, latest position marked" : "Recorded walking route, endpoint marked"
        }
        style={{ background: "#28342f", maxHeight: 360 }}
      >
        {streets &&
          frame.background.map((t) => (
            <image
              key={t.url + "-" + t.x}
              href={t.url}
              x={t.x}
              y={t.y}
              width={256}
              height={256}
              onError={() => setTileError(true)}
            />
          ))}
        <path d={frame.path} fill="none" stroke="#32251c" strokeWidth={7} strokeLinejoin="round" />
        <path d={frame.path} fill="none" stroke="#ff943d" strokeWidth={4} strokeLinejoin="round" />
        <circle cx={frame.points[0].x} cy={frame.points[0].y} r={5} fill="#fff" />
        <circle cx={last.x} cy={last.y} r={6} fill="#f97316" stroke="white" strokeWidth={2} />
      </svg>
      {streets && (
        <p className="text-sm">
          ©{" "}
          <a
            className="underline"
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap contributors
          </a>
          {tileError ? " · Some street tiles are unavailable." : ""}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="gym-secondary"
          onClick={() => {
            setFollow(!follow);
            setZoom(0);
          }}
        >
          {follow ? "Fit whole route" : "Center on endpoint"}
        </button>
        <button
          type="button"
          className="gym-secondary"
          aria-label="Zoom in"
          disabled={zoom >= 6}
          onClick={() => setZoom(zoom + 1)}
        >
          +
        </button>
        <button
          type="button"
          className="gym-secondary"
          aria-label="Zoom out"
          disabled={zoom <= -6}
          onClick={() => setZoom(zoom - 1)}
        >
          −
        </button>
        <button
          type="button"
          className="gym-secondary"
          aria-pressed={streets}
          onClick={() => {
            setTileError(false);
            setStreets(!streets);
          }}
        >
          {streets ? "Hide streets" : "Load street map"}
        </button>
      </div>
      {!streets && (
        <p className="gym-subtitle">Loading streets requests map tiles for this area from OpenStreetMap.</p>
      )}
    </div>
  );
}
