"use client";
import { useEffect, useRef, useState } from "react";
import { mapFrame } from "@/lib/walk-map";
import type { RoutePoint } from "@/lib/walk";
import { saveRepmarkFile } from "@/lib/platform-services";

const emptyRoute: RoutePoint[] = [];
export default function WalkStory({
  title,
  date,
  metrics,
  route = emptyRoute,
}: {
  title: string;
  date: string;
  metrics: [string, string][];
  route?: RoutePoint[];
}) {
  const [open, setOpen] = useState(false),
    [map, setMap] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]),
    [message, setMessage] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null),
    blob = useRef<File | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!open || !canvas.current) return;
    const c = canvas.current,
      ctx = c.getContext("2d");
    if (!ctx) return;
    let active = true;
    setReady(false);
    blob.current = null;
    ctx.fillStyle = "#141619";
    ctx.fillRect(0, 0, 720, 960);
    ctx.fillStyle = "#ff913e";
    ctx.fillRect(40, 64, 6, 56);
    ctx.font = "bold 35px system-ui";
    ctx.fillText("Repmark", 64, 106);
    ctx.fillStyle = "#eee";
    ctx.font = "bold 47px system-ui";
    ctx.fillText(title, 46, 223, 628);
    ctx.fillStyle = "#adb3b7";
    ctx.font = "26px system-ui";
    ctx.fillText(date, 48, 268);
    let y = 365;
    for (const [label, value] of metrics.filter(([name]) => !hidden.includes(name))) {
      ctx.fillStyle = "#adb3b7";
      ctx.font = "26px system-ui";
      ctx.fillText(label, 48, y);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 36px system-ui";
      ctx.fillText(value, 330, y, 338);
      y += 76;
    }
    if (map && route.length) {
      const frame = mapFrame(route, 620, 244);
      ctx.save();
      ctx.translate(50, 680);
      ctx.strokeStyle = "#ff913e";
      ctx.lineWidth = 5;
      ctx.stroke(new Path2D(frame.path));
      ctx.restore();
    }
    c.toBlob((b) => {
      if (active && b) {
        blob.current = new File([b], "repmark-walk-" + date.slice(0, 10) + ".png", { type: "image/png" });
        setReady(true);
      }
    }, "image/png");
    return () => {
      active = false;
    };
  }, [open, title, date, metrics, route, hidden, map]);
  async function exportStory(share: boolean) {
    const file = blob.current;
    if (!file) return;
    try {
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        setMessage("Story shared.");
      } else if (await saveRepmarkFile(file, file.name)) setMessage("Story image exported.");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setMessage("Could not export the story. Try Save PNG.");
    }
  }
  return (
    <div className="space-y-3">
      <button type="button" className="gym-secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Close story preview" : "Create stats story"}
      </button>
      {open && (
        <>
          <div className="flex flex-wrap gap-3">
            {metrics.map(([name]) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(name)}
                  onChange={() =>
                    setHidden(hidden.includes(name) ? hidden.filter((n) => n !== name) : [...hidden, name])
                  }
                />{" "}
                {name}
              </label>
            ))}
            {!!route.length && (
              <label>
                <input type="checkbox" checked={map} onChange={(e) => setMap(e.target.checked)} /> Include
                route outline
              </label>
            )}
          </div>
          <canvas
            ref={canvas}
            width={720}
            height={960}
            aria-label="Stats story preview"
            className="w-full max-w-64 rounded-xl"
          />
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              className="gym-primary"
              disabled={!ready}
              onClick={() => void exportStory(false)}
            >
              Save PNG
            </button>
            {ready &&
              blob.current &&
              typeof navigator !== "undefined" &&
              navigator.canShare?.({ files: [blob.current] }) && (
                <button type="button" className="gym-secondary" onClick={() => void exportStory(true)}>
                  Share image
                </button>
              )}
          </div>
          <p role="status">{message}</p>
        </>
      )}
    </div>
  );
}
