import type { Keypoint } from "@tensorflow-models/pose-detection";

export type Joint = [number | null, number | null, number];
export type PoseFrame = { ms: number; joints: Joint[] };
export const jointNames = [
  "nose","left_eye","right_eye","left_ear","right_ear","left_shoulder","right_shoulder",
  "left_elbow","right_elbow","left_wrist","right_wrist","left_hip","right_hip",
  "left_knee","right_knee","left_ankle","right_ankle",
] as const;

export function normalizedLandmarks(points: Keypoint[]): Joint[] {
  const map = new Map(points.map(point => [point.name, point]));
  const usable = (point?: Keypoint): point is Keypoint =>
    !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && (point.score ?? 0) >= .35;
  const sides = ["left","right"].map(side => ({
    shoulder: map.get(side+"_shoulder"), hip: map.get(side+"_hip"),
  })).filter(side => usable(side.shoulder) && usable(side.hip));
  if (!sides.length) return jointNames.map(() => [null,null,0]);
  const x = sides.reduce((sum,side)=>sum+side.hip!.x,0)/sides.length;
  const y = sides.reduce((sum,side)=>sum+side.hip!.y,0)/sides.length;
  const scale = sides.reduce((sum,side)=>sum+Math.hypot(side.shoulder!.x-side.hip!.x,side.shoulder!.y-side.hip!.y),0)/sides.length;
  if (scale < 5) return jointNames.map(()=>[null,null,0]);
  return jointNames.map((name,index)=>{
    const point=map.get(name);
    if(index<5 || !usable(point)) return [null,null,0];
    const dx=(point.x-x)/scale,dy=(point.y-y)/scale;
    return Math.abs(dx)<=10 && Math.abs(dy)<=10 ? [Number(dx.toFixed(4)),Number(dy.toFixed(4)),Math.min(1,point.score??0)] : [null,null,0];
  });
}

export function serializeJsonl(rows: unknown[]) {
  return rows.map(row=>JSON.stringify(row)).join("\n")+"\n";
}

export function downloadJsonl(filename: string, rows: unknown[]) {
  const url=URL.createObjectURL(new Blob([serializeJsonl(rows)],{type:"application/x-ndjson"}));
  const link=document.createElement("a");
  link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
