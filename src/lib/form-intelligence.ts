import { jointAngle } from "./rep-tracking";

export type Exercise = "squat" | "pushup" | "deadlift" | "benchpress" | "overheadpress" | "bentoverrow";
export type Landmark = { name?: string; x: number; y: number; score?: number };
export type Example = { exercise: Exercise; features: number[] };
export type Calibration = { low: number; high: number };
export type FormRecord = { date: string; exercise: Exercise; rating: number; reps: number; sets: number; range: number; coverage: number };

export function calibrate(angles: number[]): Calibration | null {
  const sorted = angles.filter(Number.isFinite).sort((a,b) => a-b);
  if (sorted.length < 20) return null;
  const low = sorted[Math.floor(sorted.length * .10)];
  const high = sorted[Math.floor(sorted.length * .90)];
  if (high - low < 35) return null;
  return { low: Math.round(low + 5), high: Math.round(high - 5) };
}

function sideMetrics(points: Landmark[], side: string) {
  const get = (joint: string) => points.find(p => p.name === side + "_" + joint && (p.score ?? 0) >= .35);
  const angle = (a: string,b: string,c: string) => {
    const joints = [get(a),get(b),get(c)];
    return joints.every(Boolean) ? jointAngle(joints[0]!,joints[1]!,joints[2]!) : null;
  };
  const shoulder = get("shoulder"), hip = get("hip"), ankle = get("ankle"), wrist = get("wrist"), knee = get("knee");
  const torsoLength = shoulder && hip ? Math.hypot(shoulder.x-hip.x,shoulder.y-hip.y) : 0;
  const tilt = shoulder && hip && torsoLength > 10 ? Math.abs(shoulder.y-hip.y)/torsoLength : null;
  return { elbow:angle("shoulder","elbow","wrist"), knee:angle("hip","knee","ankle"), hip:angle("shoulder","hip","knee"), line:angle("shoulder","hip","ankle"), shoulder:angle("hip","shoulder","elbow"), tilt,
    wristHeight: wrist && shoulder && torsoLength > 10 ? (wrist.y-shoulder.y)/torsoLength : null,
    kneeOffset: knee && ankle && torsoLength > 10 ? Math.abs(knee.x-ankle.x)/torsoLength : null };
}

export function poseFeatures(points: Landmark[]): number[] | null {
  const sides = ["left","right"].map(side => sideMetrics(points,side));
  const side = sides.find(s => [s.elbow,s.knee,s.hip,s.line,s.shoulder,s.tilt,s.wristHeight].every(v=>v!==null));
  if (!side) return null;
  return [side.elbow!/180,side.knee!/180,side.hip!/180,side.line!/180,side.shoulder!/180,side.tilt!,Math.max(-2,Math.min(2,side.wristHeight!))/2];
}

// Motion windows encode both body position and movement amplitude, normalized for camera scale.
export function motionFeatures(frames: number[][]): number[] | null {
  if (frames.length < 8 || frames.some(frame=>frame.length!==7)) return null;
  const columns = Array.from({length:7},(_,i)=>frames.map(frame=>frame[i]));
  return columns.flatMap(values=>[values.reduce((a,b)=>a+b,0)/values.length,Math.max(...values)-Math.min(...values)]);
}

export function trainClassifier(examples: Example[]) {
  const groups = new Map<Exercise, number[][]>();
  for (const example of examples) {
    if (example.features.length !== 14 || !example.features.every(Number.isFinite)) continue;
    const group = groups.get(example.exercise) ?? [];
    group.push(example.features); groups.set(example.exercise,group);
  }
  // Learn representative motion prototypes from explicitly labeled user samples.
  return [...groups].filter(([,samples])=>samples.length>=3).map(([exercise,samples])=>({
    exercise, samples, centroid: samples[0].map((_,i)=>samples.reduce((sum,s)=>sum+s[i],0)/samples.length)
  }));
}

export function identify(features: number[], model: ReturnType<typeof trainClassifier>) {
  if (model.length < 2 || features.length !== 14) return null;
  const distance = (a:number[],b:number[])=>Math.sqrt(a.reduce((sum,value,i)=>sum+(value-b[i])**2,0)/a.length);
  const ranked = model.map(group=>({exercise:group.exercise,distance:Math.min(distance(features,group.centroid),...group.samples.map(sample=>distance(features,sample)))})).sort((a,b)=>a.distance-b.distance);
  const [best,next] = ranked;
  const separation = 1-best.distance/Math.max(next.distance,.0001);
  if (best.distance > .18 || separation < .2) return null;
  return { exercise:best.exercise, separation:Math.round(separation*100) };
}

export function formCue(exercise: Exercise, points: Landmark[], side: string, moving: boolean): string | null {
  if (!moving) return null;
  const m = sideMetrics(points,side);
  switch(exercise) {
    case "pushup": return m.line !== null && m.line < 155 ? "Check your body line; shoulders, hips and ankles should move together." : null;
    case "squat": return m.tilt !== null && m.tilt < .35 ? "Your torso appears very horizontal. Check your balance and camera angle." : null;
    case "deadlift": return m.elbow !== null && m.elbow < 145 ? "Your elbows appear bent. Check that your arms stay long." : null;
    case "benchpress": return m.tilt !== null && m.tilt > .65 ? "Check that the camera sees your torso along the bench." : null;
    case "overheadpress": return m.line !== null && m.line < 155 ? "Check your trunk alignment as you press overhead." : null;
    case "bentoverrow": return m.tilt !== null && m.tilt > .85 ? "Your torso appears nearly upright. Check your row starting position." : null;
  }
}

