import type { PoseFrame } from "./data-collection";

// Identical to the 10 Hz side-view encoding and temporal pooling used for training.
export function sideViewFeatures(frames: PoseFrame[]): number[] {
  if (!frames.length) throw new Error("Empty pose clip");
  const width = 70;
  const sum = Array(width).fill(0), squares = Array(width).fill(0), motion = Array(width).fill(0);
  let index = 0, count = 0, previous: number[] | undefined;
  for (let ms=0; ms<=frames[frames.length-1].ms && ms<60000; ms+=100) {
    while (index+1<frames.length && Math.abs(frames[index+1].ms-ms)<Math.abs(frames[index].ms-ms)) index++;
    const frame=frames[index];
    const v=frame.joints.flatMap(([x,y,s]) => Math.abs(frame.ms-ms)<=150 && x!==null && y!==null && s>=.35
      ? [x/10,y/10,s,1] : [0,0,0,0]);
    v.push(1,0);
    v.forEach((value,j)=>{
      sum[j]+=value; squares[j]+=value*value;
      if(previous) motion[j]+=Math.abs(value-previous[j]);
    });
    count++; previous=v;
  }
  const average=sum.map(x=>x/count);
  return [...average,...squares.map((x,j)=>Math.sqrt(Math.max(0,x/count-average[j]**2))),...motion,count/10];
}
