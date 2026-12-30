import { distanceBetween } from "./activity";
import type { RoutePoint } from "./walk";

export function mapFrame(route: RoutePoint[], width: number, height: number, follow = false, zoomDelta = 0) {
  const projected = route.map((p) => {
    const lat = (Math.max(-85.0511, Math.min(85.0511, p.latitude)) * Math.PI) / 180;
    return {
      x: (p.longitude + 180) / 360,
      y: (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2,
      segment: p.segment,
    };
  });
  for (let i = 1; i < projected.length; i++)
    projected[i].x += Math.round(projected[i - 1].x - projected[i].x);
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of projected) {
    minX = Math.min(p.x, minX);
    maxX = Math.max(p.x, maxX);
    minY = Math.min(p.y, minY);
    maxY = Math.max(p.y, maxY);
  }
  const fit = Math.floor(
    Math.log2(
      Math.min((width - 48) / Math.max(1e-9, maxX - minX), (height - 48) / Math.max(1e-9, maxY - minY)) / 256,
    ),
  );
  const zoom = Math.max(0, Math.min(18, (follow ? 16 : Math.min(17, fit)) + zoomDelta));
  const tiles = 2 ** zoom,
    scale = 256 * tiles;
  const x0 = (follow ? projected.at(-1)!.x : (minX + maxX) / 2) * scale - width / 2;
  const y0 = (follow ? projected.at(-1)!.y : (minY + maxY) / 2) * scale - height / 2;
  const points = projected.map((p) => ({ x: p.x * scale - x0, y: p.y * scale - y0, segment: p.segment }));
  const background = [];
  for (let x = Math.floor(x0 / 256); x <= Math.floor((x0 + width) / 256); x++)
    for (
      let y = Math.max(0, Math.floor(y0 / 256));
      y <= Math.min(tiles - 1, Math.floor((y0 + height) / 256));
      y++
    )
      background.push({
        x: x * 256 - x0,
        y: y * 256 - y0,
        url:
          "https://tile.openstreetmap.org/" + zoom + "/" + (((x % tiles) + tiles) % tiles) + "/" + y + ".png",
      });
  return {
    points,
    background,
    path: points
      .map(
        (p, i) =>
          (i && p.segment === points[i - 1].segment ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1),
      )
      .join(" "),
  };
}

// Compare positions along distance, so different sampling rates do not change the match.
export function similarRoute(a: RoutePoint[], b: RoutePoint[]) {
  function sample(points: RoutePoint[]) {
    if (points.length < 3) return null;
    const sums = [0];
    for (let i = 1; i < points.length; i++) {
      if (points[i - 1].segment !== points[i].segment) return null;
      sums.push(sums[i - 1] + distanceBetween(points[i - 1], points[i]));
    }
    const length = sums.at(-1)!;
    if (length < 200) return null;
    let j = 1;
    const samples = Array.from({ length: 11 }, (_, i) => {
      const target = (length * i) / 10;
      while (j < points.length - 1 && sums[j] < target) j++;
      const f = (target - sums[j - 1]) / (sums[j] - sums[j - 1] || 1),
        p = points[j - 1],
        q = points[j];
      return {
        ...p,
        latitude: p.latitude + f * (q.latitude - p.latitude),
        longitude: p.longitude + f * (((q.longitude - p.longitude + 540) % 360) - 180),
      };
    });
    return { length, samples };
  }
  const left = sample(a),
    right = sample(b);
  if (!left || !right || Math.abs(left.length - right.length) > 0.12 * Math.max(left.length, right.length))
    return false;
  return [right.samples, [...right.samples].reverse()].some((sequence) =>
    left.samples.every((p, i) => distanceBetween(p, sequence[i]) <= 65),
  );
}
