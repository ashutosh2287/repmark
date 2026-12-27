import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { pushupArm, RepTracker, jointAngle } from "../../../src/lib/rep-tracking.ts";

const folder = process.argv[2];
const rows = JSON.parse(fs.readFileSync(path.join(folder,"pose_replay.json")));
const report = rows.map(clip => {
  const tracker = new RepTracker({low:105,high:150});
  const events = [];
  let side, last = 0, switches = 0;
  for (const {ms,points} of clip.frames) {
    const visible = [[5,7,9],[6,8,10]].map((ids,i) => ({
      side: i ? "right":"left", score:Math.min(...ids.map(j=>points[j][2])),
      joints:ids.map(j=>({x:points[j][0],y:points[j][1]}))
    })).filter(c=>c.score>=.35).sort((a,b)=>b.score-a.score);
    const arm = pushupArm(visible,side,ms-last);
    if (!arm) {
      if (ms-last>1000) { tracker.resetMovement(); side=undefined; }
      continue;
    }
    const angle = jointAngle(...arm.joints);
    if (angle === null) continue;
    if (side && side!==arm.side) { tracker.resetMovement(); switches++; }
    side=arm.side;
    last=ms;
    if (tracker.update({angle,time:ms,confidence:arm.score}).rep) events.push(ms);
  }
  return {clip:clip.clip, previous_count:clip.tracker_count, revised_count:events.length, switches, events};
});
const weak={side:"left",score:.36}, strong={side:"right",score:.99};
assert.equal(pushupArm([strong,weak],"left",67),weak);
assert.equal(pushupArm([strong],"left",200),undefined);
assert.equal(pushupArm([strong],"left",300),strong);
assert.equal(pushupArm([],undefined,1000),undefined);
// Independent scripted motions include a partial, a brief confidence dropout,
// a full occlusion, and a confidence crossover while both arms remain visible.
function scriptedCount(samples) {
  const tracker = new RepTracker({low:105,high:150});
  let count=0, side, last=0;
  samples.forEach(([angle,visible],i)=>{
    const time=i*100;
    const arm=pushupArm(visible,side,time-last);
    if (!arm) {
      if (time-last>1000) {tracker.resetMovement(); side=undefined;}
      return;
    }
    if (side && arm.side!==side) tracker.resetMovement();
    side=arm.side;
    last=time;
    if (tracker.update({angle,time,confidence:arm.score}).rep) count++;
  });
  return count;
}
const left=[weak], both=[strong,weak];
const motion=(angles,arms)=>angles.map(angle=>[angle,arms]);
const start=motion([170,170,170,135,110],left);
const bottom=motion([95,95,95],both);
const finish=motion([125,150,165,170,170],both);
assert.equal(scriptedCount([...start,...bottom,...finish]),1);
assert.equal(scriptedCount([...start,...motion([119,119,120],both),...finish]),0);
assert.equal(scriptedCount([...start,[100,[strong]],...bottom,...finish]),1);
assert.equal(scriptedCount([...start,...bottom,...motion(Array(12).fill(90),[]),...finish]),0);
fs.writeFileSync(path.join(folder,"arm_replay.json"), JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
