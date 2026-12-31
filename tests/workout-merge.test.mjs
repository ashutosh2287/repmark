import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

const require=createRequire(import.meta.url);
require.extensions[".ts"]=(module,path)=>module._compile(ts.transpileModule(readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path);
const {mergeWorkoutChange,WorkoutConflict}=require("../src/lib/workout-merge.ts");
const base=()=>({draft:{workout:{id:"workout",exercises:[{id:"bench",sets:[{id:"set",reps:8,loadKg:null,done:false}]}]},version:0,restUntil:0},entries:[]});
const change=(state,patch)=>{const next=structuredClone(state);Object.assign(next.draft.workout.exercises[0].sets[0],patch);return next;};
const set=state=>state.draft.workout.exercises[0].sets[0];

test("independent fields merge in either order",()=>{
  const before=base(), reps=change(before,{reps:11}), weight=change(before,{loadKg:30});
  for(const [first,second] of [[reps,weight],[weight,reps]])assert.deepEqual(set(mergeWorkoutChange(before,second,first)),{id:"set",reps:11,loadKg:30,done:false});
});

const {appendFix,routeStats}=require("../src/lib/walk.ts");
const {similarRoute,mapFrame}=require("../src/lib/walk-map.ts");
test("walking splits interpolate kilometre boundaries and exclude paused and missing intervals",()=>{
  const p=(m,t)=>({latitude:0,longitude:m/111194.926645,accuracy:3,timestamp:t});
  let route=[];
  for(let i=0;i<=120;i++)route=appendFix(route,p(i*10,1000+i*5000),1).route;
  const initial=routeStats(route);
  assert.ok(Math.abs(initial.metres-1200)<.1);
  assert.equal(initial.splits.length,2);
  assert.ok(Math.abs(initial.splits[0].ms-500000)<2);
  assert.equal(initial.splits[1].metres,200);
  route=appendFix(route,p(5000,900000),2).route;
  route=appendFix(route,p(8000,901000),2).route;
  const bad=appendFix(route,{...p(8010,902000),accuracy:200},3);
  assert.deepEqual(routeStats(bad.route),initial);
  assert.equal(route.at(-1).segment,3);
  assert.equal(mapFrame(route,480,260).path.split("M").length-1,3);
  assert.equal(similarRoute(route.slice(0,121),route.slice(0,121).reverse()),true);
  assert.equal(similarRoute(route,route),false);
  assert.equal(similarRoute(route.slice(0,121),route.slice(0,121).map(p=>({...p,latitude:1}))),false);
});
test("route rejects invalid fixes and frames a dateline crossing locally",()=>{
  const base={latitude:0,longitude:179.999,accuracy:5,timestamp:2000};
  assert.equal(appendFix([],{...base,latitude:NaN},0).route.length,0);
  assert.equal(appendFix([],{...base,accuracy:-1},0).route.length,0);
  const frame=mapFrame([{...base,segment:0},{...base,longitude:-179.999,segment:0}],480,260);
  assert.ok(frame.background.length>0 && frame.background.length<16);
  assert.ok(frame.points.every(p=>p.x>=0&&p.x<=480));
});
test("same-field conflict requires a recovery decision",()=>{
  const before=base();
  assert.throws(()=>mergeWorkoutChange(before,change(before,{reps:11}),change(before,{reps:12})),WorkoutConflict);
});
test("stale edits cannot resurrect a discarded or replaced workout",()=>{
  const before=base(), proposed=change(before,{reps:11}), replaced=base();
  replaced.draft.workout.id="new";
  for(const latest of [{...before,draft:null},replaced])assert.throws(()=>mergeWorkoutChange(before,proposed,latest),WorkoutConflict);
});
test("stale completion cannot erase another tab's edit",()=>{
  const before=base(), latest=change(before,{reps:11});
  assert.throws(()=>mergeWorkoutChange(before,{draft:null,entries:[{workout:before.draft.workout}]},latest),WorkoutConflict);
});
test("sync updates to entries survive independent draft edits",()=>{
  const before=base(), latest={...before,entries:[{workout:{id:"saved"},version:1}]};
  assert.deepEqual(mergeWorkoutChange(before,change(before,{reps:11}),latest).entries,latest.entries);
});
test("simultaneously starting different set timers is a conflict",()=>{
  const before=base();
  before.draft.workout.exercises[0].sets.push({id:"second",reps:8,done:false});
  const first=change(before,{startMs:10}), second=structuredClone(before);
  second.draft.workout.exercises[0].sets[1].startMs=20;
  assert.throws(()=>mergeWorkoutChange(before,first,second),WorkoutConflict);
});
test("legacy drafts preserve unrelated attributes and pending records",()=>{
  const before=base();
  before.draft.restTarget=90;
  const latest=structuredClone(before);latest.draft.restTarget=120;
  assert.equal(mergeWorkoutChange(before,change(before,{reps:11}),latest).draft.restTarget,120);
});
const {trainingTotals,periodPrefix}=require("../src/lib/training-totals.ts");
const {exerciseTimes,pause,elapsed,repeatSet}=require("../src/lib/workout-timing.ts");
const {mergeWorkoutHistory}=require("../src/lib/workout-storage.ts");
const {calculateNutrition}=require("../src/lib/nutrition.ts");

test("mixed workouts count working sets, reps, timed holds and duration correctly",()=>{
  const rep=(id,reps,warmup)=>({id,done:true,reps,warmup});
  const workout={id:"a",kind:"session",date:"2026-12-31",minutes:60,exercises:[
    {name:"Bench press",mode:"weighted",sets:[rep("w",12,true),rep("1",8),rep("2",6)]},
    {name:"Pull-up",mode:"bodyweight",sets:[rep("3",5)]},
    {name:"Plank",mode:"timed",sets:[{done:true,seconds:30}]}
  ]};
  const stats=trainingTotals([workout,{...workout,kind:"routine"}]);
  assert.deepEqual(stats.total,{sessions:1,sets:4,reps:19,warmups:1,seconds:30});
  assert.equal(stats.time,3600000);
  assert.deepEqual(mergeWorkoutHistory([{workout}],[{workout:{...workout,minutes:25},pending:"save"}]).map(r=>r.workout.minutes),[25]);
  assert.equal(mergeWorkoutHistory([{workout}],[{workout,pending:"delete"}]).filter(r=>r.pending!=="delete").length,0);
});
test("period boundaries include the previous calendar year",()=>{
  for(const [period,expected] of [["Yesterday","2026-12-31"],["Last month","2026-12"],["This month","2027-01"],["This year","2027"]])
    assert.equal(periodPrefix(period,"2027-01-01","",""),expected);
});
test("elapsed time, warm-up rest and copied-set behavior match the audit fixtures",()=>{
  assert.equal(elapsed({...pause({accumulated:0,runningSince:0},12000),runningSince:60000},68000),20000);
  const times=exerciseTimes({sets:[
    {id:"w",done:true,warmup:true,startMs:0,endMs:30000},
    {id:"1",done:true,startMs:60000,endMs:90000,previousSet:"w"},
    {id:"2",done:true,startMs:150000,endMs:180000,previousSet:"1"}
  ]});
  assert.deepEqual([times.lifting,times.rest,times.full],[60000,60000,180000]);
  const copied=repeatSet({done:true,startMs:12,reps:8});
  assert.equal(copied.done,false);assert.equal(copied.startMs,undefined);assert.equal(copied.reps,8);
});
test("existing nutrition calculation and rounded macro energy match the audit fixture",()=>{
  const n=calculateNutrition({age:30,sex:"male",heightCm:180,weightKg:80,activity:"sedentary",goal:"maintain_weight",energyMethod:"mifflin"});
  assert.deepEqual([n.bmr,n.tdee,n.targetCal],[1780,2136,2136]);
  assert.ok(Math.abs(n.proteinG*4+n.carbsG*4+n.fatsG*9-n.targetCal)<=5);
});

const {makeWorkoutExport}=require("../src/lib/workout-export.ts");

test("export preserves load, side, and timing and distinguishes pending records",()=>{
  const workout={id:"one",date:"2026-12-28",timeZone:"Asia/Kolkata",minutes:24,exercises:[{sets:[
    {id:"warmup",warmup:true,reps:8,loadKg:15,side:"left",startMs:1000,endMs:14000},
    {id:"working",reps:11,loadKg:30,side:"right",startMs:64000,endMs:79000},
  ]}]};
  const old={workout:{...workout,minutes:20},version:2};
  const removed={workout:{id:"removed",date:"2026-12-27"},version:1};
  const local={...base(),entries:[{workout,version:2,pending:"save",conflict:true},{...removed,pending:"delete"}]};
  const archive=JSON.parse(JSON.stringify(makeWorkoutExport(local,[old,removed],"2026-12-29T00:00:00.000Z")));
  assert.equal(archive.schemaVersion,1);
  assert.equal(archive.scope,"cloud-and-device");
  assert.equal(archive.units.load,"kg");
  assert.deepEqual(archive.workouts.map(row=>row.workout),[workout]);
  assert.deepEqual(archive.pendingDeletes.map(row=>row.workout.id),["removed"]);
  assert.deepEqual(archive.cloudAlternatives.map(row=>row.workout),[old.workout]);
  assert.deepEqual(archive.unfinishedDraft,local.draft);
  assert.equal(makeWorkoutExport(local,null).scope,"device-only");
});
const {summarizeTrainingSession,combineTrainingSummaries}=require("../src/lib/training-totals.ts");
const {isAccountStorageKey}=require("../src/lib/device-data.ts");

test("10,000 compact summaries match the full-history totals without carrying set rows",()=>{
  const sessions=Array.from({length:10000},(_,i)=>({
    id:String(i),kind:"session",title:"Strength",date:"2026-12-28",minutes:30,
    notes:"Sensitive notes",exercises:[
      {name:"Bench press",mode:"weighted",sets:[{reps:5,done:true},{reps:20,warmup:true,done:true},{reps:90,done:false}]},
      {name:"Barbell bench press",mode:"weighted",sets:[{reps:8,done:true}]},
      {name:"Plank",mode:"timed",sets:[{seconds:30,done:true}]},
    ],
  }));
  const compact=sessions.map(summarizeTrainingSession);
  assert.deepEqual(combineTrainingSummaries(compact),trainingTotals(sessions));
  assert.ok(JSON.stringify(compact).length<JSON.stringify(sessions).length);
  assert.equal(JSON.stringify(compact[0]).includes("Sensitive notes"),false);
});

test("device cleanup recognizes only this account's workout and preference keys",()=>{
  const owner="user-a";
  for(const key of ["repmark-attendance:user-a","ai-gym:nutrition:user-a:2026-12-28:[]","ai-gym:coach:user-a:profile","repmark-health-steps:user-a"])
    assert.equal(isAccountStorageKey(key,owner),true);
  for(const key of ["repmark-attendance:user-b","ai-gym:nutrition:user-aa:2026-12-28:[]","repmark-theme","sb-127-auth-token","repmark-health-steps:user-b"])
    assert.equal(isAccountStorageKey(key,owner),false);
});

const {activityTotals,dailyStepSource,acceptLocation}=require("../src/lib/activity.ts");
test("daily activity totals do not double count recorded walks",()=>{
  const date="2026-12-28";
  const walk={activity_date:date,scope:"walk",steps:1000,distance_m:700,duration_ms:600000};
  const daily={activity_date:date,scope:"daily",steps:4000,distance_m:null,duration_ms:0};
  assert.deepEqual(activityTotals([walk,daily],date),{steps:4000,distance:700,duration:600000,walks:1,fullDay:true});
  assert.equal(activityTotals([],date).steps,null);
});
test("Health Connect steps include days without workouts and preserve manual totals and walk distance",()=>{
  const date="2026-12-28", otherDay="2026-12-29";
  const walk={activity_date:date,scope:"walk",steps:1000,distance_m:700,duration_ms:600000};
  const manual={activity_date:date,scope:"daily",steps:3200,distance_m:null,duration_ms:0};
  const imported={[date]:4500,[otherDay]:2800,"2026-12-30":0};
  assert.deepEqual(activityTotals([walk],date,imported),{steps:4500,distance:700,duration:600000,walks:1,fullDay:false});
  assert.equal(activityTotals([walk,manual],date,imported).steps,3200);
  assert.equal(activityTotals([walk,manual],undefined,imported).steps,6000);
  assert.equal(activityTotals([],"2026-12-30",imported).steps,0);
  assert.equal(dailyStepSource([walk],date,imported),"health");
  assert.equal(dailyStepSource([walk,manual],date,imported),"manual");
  assert.equal(dailyStepSource([walk],date,{}),"walks");
});
test("walking GPS filters inaccurate readings, location jumps and tracking gaps",()=>{
  const a={latitude:0,longitude:0,accuracy:5,timestamp:1000};
  const b={...a,longitude:.0001,timestamp:11000};
  assert.ok(acceptLocation(a,b).metres>10);
  assert.equal(acceptLocation(a,{...b,accuracy:90}).metres,0);
  assert.equal(acceptLocation(a,{...b,longitude:1}).metres,0);
  assert.equal(acceptLocation(a,{...b,timestamp:40000}).metres,0);
});

test("a running fix above walking speed contributes equally to live distance and splits",()=>{
  const a={latitude:0,longitude:0,accuracy:3,timestamp:1000,segment:1};
  const b={...a,longitude:.0003,timestamp:6000};
  const run=appendFix([a],b,1,"Run");
  assert.ok(run.metres>30);
  assert.equal(routeStats(run.route,"Run").metres,run.metres);
  assert.equal(appendFix([a],b,1,"Walk").metres,0);
});

test("drop reps count toward their parent set and superset exercises count separately",()=>{
  const workout={id:"test",kind:"session",minutes:5,exercises:[
    {name:"Bench press",mode:"weighted",sets:[{done:true,reps:8,loadKg:60,round:"r"},{done:true,drop:true,reps:6,loadKg:45,round:"r"}]},
    {name:"Push-up",mode:"bodyweight",sets:[{done:true,reps:12,round:"r"}]}
  ]};
  const {total}=combineTrainingSummaries([summarizeTrainingSession(workout)]);
  assert.equal(total.sets,2);
  assert.equal(total.reps,26);
});

test("workout auto-pause triggers at five minutes without adding time away",()=>{
  const {pauseAfterAbsence}=require("../src/lib/workout-timing.ts");
  const draft={workout:{id:"current"},timer:{runningSince:1000,accumulated:500}};
  const presence={id:"current",runningSince:1000,at:10000};
  assert.equal(pauseAfterAbsence(draft,presence,309999),draft);
  assert.deepEqual(pauseAfterAbsence(draft,presence,310000),{...draft,autoPaused:true,timer:{runningSince:null,accumulated:9500}});
  assert.equal(pauseAfterAbsence(draft,{...presence,id:"old"},310000),draft);
  assert.equal(pauseAfterAbsence(draft,{...presence,runningSince:500},310000),draft);
  const paused={...draft,timer:{runningSince:null,accumulated:9500}};
  assert.equal(pauseAfterAbsence(paused,presence,310000),paused);
});
