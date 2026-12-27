// Replay the existing web rep tracker on normalized, de-identified validation clips.
import fs from "node:fs";
import { RepTracker, jointAngle } from "../../../src/lib/rep-tracking.ts";

const settings={
  squat:{low:100,high:155,joints:[[11,13,15],[12,14,16]]},
  pushup:{low:105,high:150,joints:[[5,7,9],[6,8,10]]},
};
const clips=JSON.parse(fs.readFileSync(0,"utf8"));
const results=[];
for(const clip of clips){
  const config=settings[clip.exercise];
  if(!config){results.push({supported:false});continue;}
  const tracker=new RepTracker(config);
  let side, count=0;
  for(const frame of clip.frames){
    const candidates=config.joints.map((indices,index)=>{
      const points=indices.map(i=>frame.joints[i]);
      return {index,points,score:Math.min(...points.map(p=>p[0]===null||p[1]===null?0:p[2]))};
    }).filter(c=>c.score>=.35).sort((a,b)=>b.score-a.score);
    const selected=candidates.find(c=>c.index===side&&c.score>=candidates[0].score-.15)??candidates[0];
    if(!selected)continue;
    const angle=jointAngle(...selected.points.map(([x,y])=>({x:x*100,y:y*100})));
    if(angle===null)continue;
    if(side!==undefined&&side!==selected.index)tracker.resetMovement();
    side=selected.index;
    if(tracker.update({angle,time:frame.ms,confidence:selected.score}).rep)count++;
  }
  results.push({supported:true,rep_count:count});
}
console.log(JSON.stringify(results));
