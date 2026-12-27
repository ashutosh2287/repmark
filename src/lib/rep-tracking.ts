export type RepMeasurement = {
  low: number;
  high: number;
  durationMs: number;
  confidence: number;
};

type Sample = { angle: number; time: number; confidence: number };
type Thresholds = { low: number; high: number; reverse?: boolean };
type Phase = "waiting" | "ready" | "moving" | "target";

export function jointAngle(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) {
  const ax = a.x - b.x, ay = a.y - b.y, cx = c.x - b.x, cy = c.y - b.y;
  const magnitude = Math.hypot(ax, ay) * Math.hypot(cx, cy);
  if (!Number.isFinite(magnitude) || magnitude < 25) return null;
  return Math.acos(Math.max(-1, Math.min(1, (ax * cx + ay * cy) / magnitude))) * 180 / Math.PI;
}

export class RepTracker {
  phase: Phase = "waiting";
  partials = 0;
  private samples: Sample[] = [];
  private lastTime = 0;
  private stableSince = 0;
  private stableFrames = 0;
  private low = 180;
  private high = 0;
  private started = 0;
  private homeAngle = 0;
  private confidenceSum = 0;
  private count = 0;

  constructor(private thresholds: Thresholds) {}

  resetMovement() {
    this.phase = "waiting";
    this.samples = [];
    this.stableSince = 0;
    this.stableFrames = 0;
    this.lastTime = 0;
  }

  update(sample: Sample): { angle: number; rep?: RepMeasurement } {
    if (this.lastTime && sample.time - this.lastTime > 900) this.resetMovement();
    this.lastTime = sample.time;
    this.samples.push(sample);
    if (this.samples.length > 3) this.samples.shift();
    const sorted = this.samples.map(s => s.angle).sort((a, b) => a - b);
    const angle = sorted[Math.floor(sorted.length / 2)];
    const { low, high, reverse } = this.thresholds;
    const home = reverse ? angle <= low : angle >= high;
    const target = reverse ? angle >= high : angle <= low;
    const departed = reverse ? angle >= low + 15 : angle <= high - 15;
    const expected = this.phase === "waiting" || this.phase === "target" ? home : this.phase === "moving" ? target : false;
    if (expected) {
      if (!this.stableFrames) this.stableSince = sample.time;
      this.stableFrames++;
    } else {
      this.stableFrames = 0;
    }
    const stable = this.stableFrames >= 2 && sample.time - this.stableSince >= 55;

    if (this.phase === "waiting" && stable) {
      this.phase = "ready";
      this.homeAngle = angle;
      this.stableFrames = 0;
    } else if (this.phase === "ready" && departed) {
      this.phase = "moving";
      this.started = sample.time;
      this.low = Math.min(this.homeAngle, angle);
      this.high = Math.max(this.homeAngle, angle);
      this.confidenceSum = 0;
      this.count = 0;
    }

    if (this.phase === "ready" && home) this.homeAngle = angle;

    if (this.phase === "moving" || this.phase === "target") {
      this.low = Math.min(this.low, angle);
      this.high = Math.max(this.high, angle);
      this.confidenceSum += sample.confidence;
      this.count++;
      if (this.phase === "moving" && stable && target) {
        this.phase = "target";
        this.stableFrames = 0;
      } else if (this.phase === "moving" && home) {
        if (this.high - this.low >= 20) this.partials++;
        this.phase = "ready";
        this.homeAngle = angle;
        this.stableFrames = 0;
      } else if (this.phase === "target" && stable && home) {
        const durationMs = sample.time - this.started;
        const rep = { low: this.low, high: this.high, durationMs, confidence: this.confidenceSum / this.count };
        this.phase = "ready";
        this.homeAngle = angle;
        this.stableFrames = 0;
        if (durationMs >= 350 && durationMs <= 30000) return { angle, rep };
      }
    }
    return { angle };
  }
}

export function reviewSession(reps: RepMeasurement[], trackedFrames: number, totalFrames: number, low: number, high: number, partials = 0) {
  const coverage = totalFrames ? trackedFrames / totalFrames : 0;
  if (!reps.length) return { coverage, rating: null, range: null, averageDuration: null, averageLow: null, averageHigh: null };
  const average = (get: (rep: RepMeasurement) => number) => reps.reduce((sum, rep) => sum + get(rep), 0) / reps.length;
  const range = average(rep => Math.min(1, (rep.high - rep.low) / (high - low + 15)));
  const confidence = average(rep => rep.confidence);
  return {
    coverage,
    rating: Math.round(100 * (range * 0.50 + confidence * 0.15 + coverage * 0.15 + (reps.length / (reps.length + partials)) * 0.20)),
    range: Math.round(average(rep => rep.high - rep.low)),
    averageDuration: average(rep => rep.durationMs) / 1000,
    averageLow: Math.round(average(rep => rep.low)),
    averageHigh: Math.round(average(rep => rep.high)),
  };
}
/** Prefer the current visible arm; tolerate a short dropout before restarting on the other arm. */
export function pushupArm<T extends { side: string; score: number }>(
  visible: T[], current: string | undefined, elapsedSinceTrackedMs: number
): T | undefined {
  const previous = visible.find(arm => arm.side === current);
  if (previous) return previous;
  if (current && elapsedSinceTrackedMs <= 250) return undefined;
  return visible[0];
}
