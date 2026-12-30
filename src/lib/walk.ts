import { acceptLocation, distanceBetween, type LocationSample } from "./activity";

export const sports = ["Walk", "Run", "Trail run", "Hike", "Cycling", "Inline skating", "Wheelchair"] as const;
export type Sport = typeof sports[number];
export const footSport = (sport: Sport = "Walk") => ["Walk", "Run", "Trail run", "Hike"].includes(sport);
const speedLimit = (sport: Sport) => ({Walk:4.5, Run:13, "Trail run":13, Hike:5, Cycling:35, "Inline skating":20, Wheelchair:15})[sport];
export type RoutePoint = LocationSample & { segment: number };
export type WalkDetails = {
  sport?: Sport;
  title?: string;
  elapsedMs?: number;
  movingMs?: number;
  started?: number;
  sensor?: "counter" | "detector" | "motion";
  splits?: Split[];
  sharedRoute?: RoutePoint[];
};
export type Split = { metres: number; ms: number };
export type Draft = {
  sport?: Sport;
  id: string;
  date: string;
  mode: "outdoor" | "indoor";
  steps: number | null;
  metres: number | null;
  elapsed: number;
  startedAt: number | null;
  timeZone: string;
  began?: number;
  ended?: number;
  route?: RoutePoint[];
  segment?: number;
  sensor?: WalkDetails["sensor"];
  native?: boolean;
};

export function appendFix(route: RoutePoint[], fix: LocationSample, segment: number, sport: Sport = "Walk") {
  const last = route.at(-1);
  const previous = last?.segment === segment ? last : null;
  const { sample, metres } = acceptLocation(previous, fix, speedLimit(sport));
  if (sample !== fix) return { route, metres: 0 };
  // A long gap or an implausible jump starts a separate line.
  if (previous && !metres) segment++;
  return { route: [...route, { ...fix, segment }], metres };
}

export function routeStats(route: RoutePoint[], sport: Sport = "Walk") {
  let metres = 0,
    movingMs = 0,
    span = 0,
    duration = 0;
  const splits: Split[] = [];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i];
    if (a.segment !== b.segment) continue;
    let length = distanceBetween(a, b);
    const delta = b.timestamp - a.timestamp;
    if (length <= 0 || delta <= 0 || delta > 30000 || length > delta * speedLimit(sport) / 1000) continue;
    metres += length;
    movingMs += delta;
    const msPerMetre = delta / length;
    while (length >= 1000 - span) {
      const remaining = 1000 - span;
      splits.push({ metres: 1000, ms: Math.round(duration + remaining * msPerMetre) });
      length -= remaining;
      span = 0;
      duration = 0;
    }
    span += length;
    duration += length * msPerMetre;
  }
  if (span >= 1) splits.push({ metres: Math.round(span * 10) / 10, ms: Math.round(duration) });
  return { metres, movingMs, splits };
}

export function localRouteKey(user: string, id: string) {
  return "repmark-route:" + user + ":" + id;
}
export function readRoute(user: string, id: string): RoutePoint[] {
  try {
    return JSON.parse(localStorage.getItem(localRouteKey(user, id)) ?? "[]");
  } catch {
    return [];
  }
}

export type NativeState = {
  sport?: Sport;
  id: string;
  date: string;
  mode: Draft["mode"];
  timeZone: string;
  began: number;
  ended?: number;
  status: "paused" | "running" | "finished";
  activeMs: number;
  steps: number | null;
  sensor?: WalkDetails["sensor"];
  message: string;
  fixes: (LocationSample & { leg: number })[];
  offset: number;
  priorMetres?: number;
  priorSteps?: number;
};
export type WalkDevice = {
  start(options: {
    sport?: Sport;
    user: string;
    id: string;
    date: string;
    mode: Draft["mode"];
    timeZone: string;
    priorSteps?: number;
    priorMetres?: number;
    priorActiveMs?: number;
  }): Promise<void>;
  state(options: { user: string; id?: string; offset: number }): Promise<{ walk?: NativeState }>;
  command(options: {
    user: string;
    id: string;
    action: "pause" | "finish" | "clear" | "detach";
  }): Promise<void>;
};
export let walkDevice: WalkDevice | undefined;
export function configureWalkDevice(device: WalkDevice) {
  walkDevice = device;
}
