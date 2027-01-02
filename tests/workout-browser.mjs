import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { readFile } from "node:fs/promises";
import { randomUUID as id } from "node:crypto";
import { chromium } from "playwright";
import { verifyWalkFlow } from "./walk-flow.mjs";

const listener=createServer();
await new Promise((resolve,reject)=>{listener.once("error",reject);listener.listen(0,"127.0.0.1",resolve);});
const port=listener.address().port;
await new Promise(resolve=>listener.close(resolve));
const base="http://127.0.0.1:"+port;
const production=process.env.REPMARK_TEST_PRODUCTION==="1";
const server=spawn(process.execPath,["node_modules/next/dist/bin/next",production?"start":"dev","--hostname","127.0.0.1","--port",String(port)],{
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:50998",NEXT_PUBLIC_SUPABASE_ANON_KEY:"test-placeholder",GROQ_API_KEY:"",REPMARK_BUILD_DIR:production?(process.env.REPMARK_BUILD_DIR||".next"):".next-regression",NEXT_TELEMETRY_DISABLED:"1"},stdio:"inherit"
});
let browser;
async function waitForServer(){
  for(let i=0;i<120;i++){
    try {if((await fetch(base+"/signin",{signal:AbortSignal.timeout(2000)})).ok)return;}catch{}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  throw Error("Isolated test server did not start.");
}
async function waitForOfflineShell(page,cacheName) {
  await page.evaluate(async name=>{
    await navigator.serviceWorker.ready;
    const cache=await caches.open(name);
    for(let attempt=0;attempt<150;attempt++){
      if(navigator.serviceWorker.controller?.state==="activated" && await cache.match(location.href))return;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw Error("The page did not finish caching for offline use.");
  },cacheName);
}
async function fixture(){
  const user={id:id(),aud:"authenticated",role:"authenticated",email:"fixture@example.test",app_metadata:{},user_metadata:{}};
  async function device({offlineReady=false}={}){
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:offlineReady?"allow":"block"});
    await context.addCookies([{url:base,name:"aigym_user",value:user.id}]);
    await context.addInitScript(user=>{
      // Disable notifications to exercise storage updates from a genuinely stale tab.
      window.BroadcastChannel=undefined;
      if(sessionStorage.getItem("fixture-signed-out"))return;
      localStorage.setItem("aigym_user","legacy identity");
      localStorage.setItem("aigym_token","legacy token");
      localStorage.setItem("sb-127-auth-token",JSON.stringify({access_token:"fixture",refresh_token:"fixture",expires_at:Math.floor(Date.now()/1000)+3600,token_type:"bearer",user}));
    },user);
    await context.route("**/*",mockApi);
    return context;
  }
  let saved=[];
  let dropNextSave=false;
  async function mockApi(r){
    const url=new URL(r.request().url());
    if(url.origin!==base)return r.abort();
    if(!url.pathname.startsWith("/api/"))return r.continue();
    let json=[];
    if(url.pathname==="/api/workouts"){
      if(r.request().method()==="POST"){
        const workout=r.request().postDataJSON();
        const existing=saved.find(row=>row.workout.id===workout.id);
        if(existing) assert.deepEqual(workout,existing.workout);
        const entry=existing??{workout,version:1};
        if(!existing)saved.unshift(entry);
        if(dropNextSave){dropNextSave=false;return r.abort("failed");}
        json=entry;
      }
      else if(r.request().method()==="DELETE"){
        saved=saved.filter(row=>row.workout.id!==url.searchParams.get("id"));
        return r.fulfill({status:204});
      }
      else json={items:saved,more:false};
    }else if(url.pathname.endsWith("/user"))json=user;
    return r.fulfill({json});
  }
  const c=await device();
  const a=await c.newPage(),b=await c.newPage();
  a.setDefaultTimeout(15000);b.setDefaultTimeout(15000);
  // Keep stale tabs independent even if the browser focuses a different page.
  await c.addInitScript(()=>window.addEventListener("focus",e=>e.stopImmediatePropagation(),true));
  const button=(p,name)=>p.getByRole("button",{name,exact:true});
  const reps=p=>p.getByLabel("Reps",{exact:true});
  const weight=p=>p.getByLabel("Weight (kg)",{exact:true});
  const read=p=>p.evaluate(async userId=>new Promise((resolve,reject)=>{
    const open=indexedDB.open("ai-gym-workout-log");
    open.onsuccess=()=>{const db=open.result,tx=db.transaction("accounts","readonly"),req=tx.objectStore("accounts").get(userId);tx.oncomplete=()=>{db.close();resolve(req.result)};tx.onabort=()=>reject(tx.error);};
    open.onerror=()=>reject(open.error);
  }),user.id);
  const until=async(p,predicate)=>{
    for(let i=0;i<100;i++){const state=await read(p);if(predicate(state))return state;await new Promise(resolve=>setTimeout(resolve,50));}
    throw Error("Expected durable state was not reached.");
  };
  await a.goto(base+"/signin");
  await a.evaluate(async userId=>new Promise((resolve,reject)=>{
    const open=indexedDB.open("ai-gym-workout-log",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("accounts");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction("accounts","readwrite");
      tx.objectStore("accounts").put({draft:{
        version:0,restUntil:0,timer:{accumulated:0,runningSince:Date.now()},
        workout:{id:crypto.randomUUID(),kind:"session",title:"Workout",notes:"Legacy fixture",startedAt:new Date(Date.now()-60000).toISOString(),
          date:new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),
          timeZone:"UTC",minutes:0,exercises:[{id:crypto.randomUUID(),name:"Bench press",mode:"weighted",
            sets:[{id:crypto.randomUUID(),reps:8,seconds:null,loadKg:null,done:false}]}]}
      },entries:[]},userId);
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),user.id);
  await a.goto(base+"/workouts");
  await reps(a).waitFor();
  assert.equal(await reps(a).inputValue(),"8");
  assert.equal((await read(a)).draft.workout.notes,"Legacy fixture");
  await b.goto(base+"/workouts");await reps(b).waitFor();
  await a.getByText("Synced",{exact:true}).waitFor();
  await b.getByText("Synced",{exact:true}).waitFor();
  return {c,a,b,reps,weight,button,until,device,userId:user.id,getSaved:()=>saved,dropSave:()=>{dropNextSave=true;}};
}
try{
  await waitForServer();
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_PATH||undefined});
  {
    const {c,a,b,until,userId}=await fixture();
    try {
      await b.close();
      await a.bringToFront();
      const {draft}=await until(a,state=>!!state?.draft?.timer);
      const started=Date.now()-360000;
      await a.evaluate(async ({userId,started,id})=>{
        localStorage.setItem("repmark-workout-presence:"+userId,JSON.stringify({id,runningSince:started,at:started+10000}));
        const open=indexedDB.open("ai-gym-workout-log");
        await new Promise((resolve,reject)=>{
          open.onerror=reject;
          open.onsuccess=()=>{
            const db=open.result,tx=db.transaction("accounts","readwrite"),store=tx.objectStore("accounts");
            const req=store.get(userId);
            req.onsuccess=()=>{
              const state=req.result;
              state.draft.timer={accumulated:0,runningSince:started};
              store.put(state,userId);
            };
            tx.oncomplete=()=>{db.close();resolve();};
            tx.onabort=reject;
          };
        });
      },{userId,started,id:draft.workout.id});
      await a.evaluate(()=>window.dispatchEvent(new Event("repmark-workout-changed")));
      await a.getByText("Workout paused while you were away.",{exact:true}).waitFor();
      const paused=await until(a,state=>state?.draft?.autoPaused);
      assert.deepEqual(paused.draft.timer,{accumulated:10000,runningSince:null});
      await a.getByRole("button",{name:"Resume workout",exact:true}).click();
      await until(a,state=>state?.draft?.timer?.runningSince>started && !state.draft.autoPaused);
      console.log("PASS workout lifecycle reconciliation pauses at the last visible checkpoint and can resume");
    }finally{await c.close();}
  }
  {
    const {c,a,b,userId,until}=await fixture();
    await b.close();
    await a.bringToFront();
    const staleDates=["2025-11-20","2025-12-21","2025-12-22","2025-12-23"];
    const remote=new Set(staleDates);
    const cleared=[];
    try {
      await a.route("**/api/supabase/rest/v1/gym_attendance*",async route=>{
        const request=route.request(),params=new URL(request.url()).searchParams;
        if(request.method()==="DELETE"){
          assert.deepEqual(params.getAll("user_id"),["eq."+userId]);
          assert.equal(params.getAll("visit_date").length,1);
          const date=params.get("visit_date")?.replace(/^eq\./,"");
          assert.ok(date && staleDates.includes(date));
          cleared.push(date);
          remote.delete(date);
          return route.fulfill({status:204});
        }
        if(request.method()==="POST"){
          remote.add(request.postDataJSON().visit_date);
          return route.fulfill({status:201,json:[]});
        }
        const cursor=params.getAll("visit_date");
        assert.ok(cursor.length===0 || (cursor.length===1 && cursor[0].startsWith("gt.")));
        const after=cursor[0]?.slice(3)??"";
        return route.fulfill({json:[...remote].sort().filter(x=>x>after).slice(0,1).map(visit_date=>({visit_date}))});
      });
      await a.evaluate(({userId,staleDates})=>{
        localStorage.setItem("repmark-attendance:"+userId,JSON.stringify({visits:staleDates,pending:{
          [staleDates[1]]:{visited:false,id:"one"},[staleDates[2]]:{visited:false,id:"two"}
        }}));
      },{userId,staleDates});
      const before=(await until(a,state=>!!state?.draft?.timer)).draft;
      await a.goto(base+"/dashboard");
      const hold=a.getByRole("button",{name:/Hold to mark today/});
      await hold.click();
      await hold.waitFor();
      await a.waitForFunction(id=>{
        const snap=JSON.parse(localStorage.getItem("repmark-attendance:"+id)??"{}");
        return snap.visits?.length===2 && Object.keys(snap.pending??{}).length===0;
      },userId);
      assert.deepEqual([...remote].sort(),[staleDates[0],staleDates[3]]);
      const bounds=await hold.boundingBox();
      await a.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
      await a.mouse.down();
      await a.waitForURL(base+"/workouts");
      await a.getByRole("heading",{name:"Workout editor"}).waitFor();
      const reopened=(await until(a,state=>!!state?.draft?.timer)).draft;
      assert.equal(reopened.workout.id,before.workout.id);
      assert.deepEqual(reopened.timer,before.timer);
      await a.mouse.up();
      await a.waitForFunction(({id,count})=>{
        const snap=JSON.parse(localStorage.getItem("repmark-attendance:"+id)??"{}");
        return snap.visits?.length===count && Object.keys(snap.pending??{}).length===0;
      },{id:userId,count:3});
      assert.deepEqual(cleared,staleDates.slice(1,3));
      assert.equal(remote.size,3);
      assert.equal(await a.getByRole("button",{name:/clear.*visit/i}).count(),0);
      console.log("PASS date-scoped queued clears, capped attendance pages and hold-to-mark preserving an existing timer");
    }finally{await c.close();}
  }
  {
    const {c,a,device}=await fixture();
    try {await a.goto(base+"/activity");await verifyWalkFlow(a);}
    finally {await c.close();}
    if(production){
      const offline=await device({offlineReady:true});
      try{
        let page=await offline.newPage();
        await page.goto(base+"/activity");
        await waitForOfflineShell(page,"repmark-activity-shell-v1");
        await page.close();await offline.setOffline(true);
        page=await offline.newPage();await page.goto(base+"/activity");
        await page.getByRole("button",{name:"Log manually",exact:true}).click();
        await page.getByLabel("Activity title").fill("Offline walk fixture");
        await page.getByLabel("Distance (km)",{exact:true}).fill("1.25");
        await page.getByRole("button",{name:"Save activity"}).click();
        await page.getByRole("heading",{name:"Offline walk fixture"}).waitFor();
        const detailUrl=page.url();
        await page.close();page=await offline.newPage();await page.goto(detailUrl);
        await page.getByRole("heading",{name:"Offline walk fixture"}).waitFor();
        console.log("PASS cached PWA offline walk creation and cold reopening of saved details");
      }finally{await offline.close();}
    }
  }
  {
    const publicPage=await browser.newPage({serviceWorkers:"block"});
    try {
      await publicPage.goto(base+"/register");
      await publicPage.getByRole("link",{name:"Privacy and your data"}).click();
      await publicPage.getByRole("heading",{name:"Privacy and your data",exact:true}).waitFor();
      assert.equal(new URL(publicPage.url()).pathname,"/privacy");
      console.log("PASS privacy notice is readable before account creation");
    } finally {await publicPage.close();}
  }
  for(const reverse of [false,true]){
    const {c,a,b,reps,weight,until}=await fixture();
    try{
      if(reverse){await weight(b).fill("30");await until(b,s=>s?.draft?.workout.exercises[0].sets[0].loadKg===30);await reps(a).fill("11");}
      else{await reps(a).fill("11");await until(a,s=>s?.draft?.workout.exercises[0].sets[0].reps===11);await weight(b).fill("30");}
      await until(a,s=>{const set=s?.draft?.workout.exercises[0].sets[0];return set?.reps===11&&set.loadKg===30;});
      await a.reload();await reps(a).waitFor();assert.equal(await reps(a).inputValue(),"11");assert.equal(await weight(a).inputValue(),"30");
      console.log("PASS concurrent independent edits",reverse?"weight first":"reps first");
      if(!reverse){
        const blocked=await b.evaluate(()=>new Promise(resolve=>{
          // Exact database-open call in the pre-fix client, including version.
          const old=indexedDB.open("ai-gym-workout-log",1);
          old.onerror=()=>resolve(old.error?.name);
          old.onsuccess=()=>{old.result.close();resolve("opened");};
        }));
        assert.equal(blocked,"VersionError");
        console.log("PASS version-1 draft migrated and an older tab cannot write a stale snapshot");
        await a.setViewportSize({width:1440,height:900});
        await a.locator(".gym-main").evaluate(async main=>{
          await Promise.allSettled(main.getAnimations().map(animation=>animation.finished));
        });
        await a.setViewportSize({width:320,height:568});
        const dimensions=await a.evaluate(()=>({
          width:document.documentElement.scrollWidth,
          viewport:innerWidth,
          topbar:document.querySelector(".gym-avatar-button").getBoundingClientRect().right,
          minSetButton:Math.min(...Array.from(document.querySelectorAll(".gym-workout-set button")).filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect().height)),
        }));
        assert.ok(dimensions.width<=dimensions.viewport,"Workout Log must fit immediately after resizing");
        assert.ok(dimensions.topbar<=dimensions.viewport,"Profile control must stay on screen");
        assert.ok(dimensions.minSetButton>=44,"Set controls must have a 44 px touch target");
        console.log("PASS 320 px reflow and 44 px set controls");

      }

    }finally{await c.close();}
  }
  {
    const {c,a,b,reps,button,until}=await fixture();
    try{
      await reps(a).fill("11");await until(a,s=>s?.draft?.workout.exercises[0].sets[0].reps===11);
      assert.equal(await reps(b).inputValue(),"8","Second editor must retain its stale fixture before the competing edit.");
      await reps(b).fill("12");
      const state=await until(b,s=>s?.recoveries?.length>0);
      assert.equal(state.draft.workout.exercises[0].sets[0].reps,11);
      assert.equal(state.recoveries[0].draft.workout.exercises[0].sets[0].reps,12);
      await b.reload();await b.getByText("Recovered workout edits",{exact:true}).waitFor();
      await button(b,"Exit workout").click();b.once("dialog",d=>d.accept());await button(b,"Discard workout").click();
      await button(b,"Open recovered draft").click();await until(b,s=>s?.draft?.workout.exercises[0].sets[0].reps===12);
      console.log("PASS conflict review survives reload and can be opened explicitly");
    }finally{await c.close();}
  }
  {
    const {c,a,b,button,reps,until}=await fixture();
    try{
      await button(a,"Exit workout").click();a.once("dialog",d=>d.accept());await button(a,"Discard workout").click();await until(a,s=>s?.draft===null);
      await reps(b).fill("11");const state=await until(b,s=>s?.recoveries?.length>0);
      assert.equal(state.draft,null);assert.equal(state.recoveries[0].draft.workout.exercises[0].sets[0].reps,11);
      console.log("PASS stale edit after discard retains recovery without resurrecting draft");
    }finally{await c.close();}
  }
  {
    const {c,a,b,button,until}=await fixture();
    try{
      await button(a,"Mark done").click();
      await until(a,s=>s?.draft?.workout.exercises[0].sets[0].done);
      await b.reload();await button(b,"✓ Done").waitFor();await b.getByText("Synced",{exact:true}).waitFor();
      // Both editors have the same completed draft before one finishes.
      await button(a,"Finish workout").click();
      await until(a,s=>s?.draft===null && s.entries.length===1);
      await button(b,"Finish workout").click();
      const state=await until(b,s=>s?.draft===null && s.entries.length===1 && s.recoveries?.length>0);
      assert.equal(state.entries.length,1);
      console.log("PASS two tabs finishing one workout keep one saved entry");
      // The ordinary logging workflow remains available after the conflict.
      await button(a,"Start workout").click();
      await a.getByRole("combobox",{name:"Exercise name",exact:true}).fill("Bench press");
      await a.getByRole("option",{name:"Bench press",exact:true}).click();
      await button(a,"Show previous sets").click();
      await button(a,"Copy these sets").click();
      await button(a,"Time this set").click();
      await button(a,"Pause workout").click();
      await button(a,"Resume workout").click();
      await a.getByRole("button",{name:/^Done ·/}).click();
      await until(a,s=>s?.draft?.workout.exercises[0].sets[0].done);
      await button(a,"Finish workout").click();
      await until(a,s=>s?.draft===null && s.entries.length===2);
      console.log("PASS previous-set copy, timing, pause/resume and next workout save");
      await a.getByText("Tools",{exact:true}).click();
      const report=await Promise.all([
        a.waitForEvent("download"),
        button(a,"Export workout history").click(),
      ]);
      const data=JSON.parse(await readFile(await report[0].path(),"utf8"));
      assert.equal(data.schemaVersion,1);
      assert.equal(data.scope,"cloud-and-device");
      assert.equal(data.workouts.length,2);
      assert.equal(data.workouts[0].workout.exercises[0].sets[0].reps,8);
      assert.equal(data.workouts.filter(row=>row.workout.durationMs!==undefined).length,2);
      console.log("PASS versioned workout export contains saved workouts and timing");

      await c.route("**/api/workouts?page=*",r=>r.abort("internetdisconnected"));
      if(!await button(a,"Export workout history").isVisible())await a.locator("summary").filter({hasText:/^Tools$/}).click();
      const [download]=await Promise.all([a.waitForEvent("download"),button(a,"Export workout history").click()]);
      const local=JSON.parse(await readFile(await download.path(),"utf8"));
      assert.equal(local.scope,"device-only");assert.equal(local.workouts.length,2);
      console.log("PASS workout export remains available when cloud history fails");

      const sessionCache=await a.evaluate(()=>({
        token:localStorage.getItem("aigym_token"),identity:localStorage.getItem("aigym_user"),
        sdk:!!localStorage.getItem("sb-127-auth-token"),
      }));
      assert.deepEqual(sessionCache,{token:null,identity:null,sdk:true});
      assert.equal((await c.cookies()).find(cookie=>cookie.name==="aigym_user")?.value,"1");
      console.log("PASS session cleanup retains Supabase login and removes legacy copies");
    }finally{await c.close();}
  }

  {
    const {c,a,button,until,device,getSaved,dropSave}=await fixture();
    try{
      await button(a,"Mark done").click();
      await until(a,s=>s?.draft?.workout.exercises[0].sets[0].done);
      dropSave();
      await button(a,"Finish workout").click();
      await until(a,s=>s?.entries[0]?.pending==="save");
      await a.getByRole("status").filter({hasText:"1 pending on this device"}).waitFor();
      await button(a,"Sync now").click();
      const saved=await until(a,s=>s?.entries.length===1 && !s.entries[0].pending);
      assert.equal(getSaved().length,1);
      const second=await device();
      try{
        const page=await second.newPage();
        await page.goto(base+"/workouts");
        await page.getByText("Synced",{exact:true}).waitFor();
        const copied=await until(page,s=>s?.entries.length===1);
        assert.deepEqual(copied.entries,saved.entries);
        assert.equal(copied.draft,null);
        console.log("PASS lost save response retries once and a separate browser context recovers the workout");
      }finally{await second.close();}
    }finally{await c.close();}
  }

  if(production){
    const {c,device}=await fixture();
    const offline=await device({offlineReady:true});
    try{
      const page=await offline.newPage();
      await page.goto(base+"/workouts");
      await page.getByRole("button",{name:"Start workout",exact:true}).click();
      const picker=page.getByRole("combobox",{name:"Exercise name",exact:true});
      await picker.fill("Bench press");
      await page.getByRole("option",{name:"Bench press",exact:true}).click();
      await page.getByRole("button",{name:"Add exercise",exact:true}).click();
      await page.getByLabel("Reps",{exact:true}).fill("11");
      await waitForOfflineShell(page,"repmark-workout-shell-v1");
      await page.close();
      await offline.setOffline(true);
      const resumed=await offline.newPage();
      await resumed.goto(base+"/workouts");
      const reps=resumed.getByLabel("Reps",{exact:true});
      await reps.waitFor();
      assert.equal(await reps.inputValue(),"11");
      await reps.fill("12");
      await resumed.getByRole("button",{name:"Mark done",exact:true}).click();
      await resumed.getByRole("button",{name:"Finish workout",exact:true}).click();
      await resumed.getByText(/Saved on this device\. Waiting for connection/).waitFor();
      await offline.setOffline(false);
      await resumed.getByText("Synced",{exact:true}).waitFor();
      console.log("PASS cold offline reopening, working-set edit and reconnect sync");
      await resumed.evaluate(()=>{
        const user=JSON.parse(localStorage.getItem("sb-127-auth-token")).user.id;
        localStorage.setItem("repmark-favorites:"+user,"fixture");
        localStorage.setItem("repmark-favorites:other-owner","retain");
        sessionStorage.setItem("fixture-signed-out","1");
      });
      await resumed.getByRole("button",{name:"Open my profile"}).click();
      resumed.once("dialog",d=>d.accept());
      await resumed.getByRole("button",{name:"Clear this device and sign out"}).click();
      await resumed.getByRole("heading",{name:"Welcome back",exact:true}).waitFor();
      assert.deepEqual(await resumed.evaluate(()=>[localStorage.getItem("sb-127-auth-token"),
        localStorage.getItem("repmark-favorites:other-owner"),
        Object.keys(localStorage).filter(k=>k.startsWith("repmark-favorites:")).length]),[null,"retain",1]);
      console.log("PASS clear device signs out and retains another account's device data");
    }finally{await offline.close();await c.close();}
  }

  {
    const {c,a,button,until,getSaved}=await fixture();
    try{
      await button(a,"Mark done").click();
      await button(a,"Finish workout").click();
      await until(a,state=>state?.draft===null&&state.entries.length===1&&!state.entries[0].pending);
      await button(a,"Delete day's workouts").click();
      await a.getByRole("button",{name:"Permanently delete selected records"}).click();
      await until(a,state=>state?.entries.length===0);
      assert.equal(getSaved().length,0);
      console.log("PASS date-level workout deletion removes saved history");
    }finally{await c.close();}
  }
  {
    const {c,a}=await fixture();
    try {
      let submitted=0;
      await c.route("**/api/account/delete",route=>{
        if(route.request().method()==="GET")return route.fulfill({json:{enabled:true}});
        submitted++;
        const {password,confirmation}=route.request().postDataJSON();
        assert.equal(confirmation,"DELETE");
        return password==="synthetic-correct"?route.fulfill({json:{deleted:true}}):route.fulfill({status:403,json:{error:"Password verification failed."}});
      });
      await a.evaluate(()=>{
        const owner=JSON.parse(localStorage.getItem("sb-127-auth-token")).user.id;
        localStorage.setItem("repmark-favorites:"+owner,"fixture");
        localStorage.setItem("repmark-favorites:other-owner","retain");
      });
      await a.getByRole("button",{name:"Open my profile"}).click();
      await a.getByText("Delete account",{exact:true}).click();
      const submit=a.getByRole("button",{name:"Permanently delete account"});
      assert.equal(await submit.isDisabled(),true);
      await a.getByLabel("Current password",{exact:true}).fill("synthetic-incorrect");
      await a.getByLabel("Type DELETE to confirm").fill("DELETE");
      await submit.click();
      await a.getByText("Password verification failed.",{exact:true}).waitFor();
      assert.equal(submitted,1);
      await a.getByLabel("Current password",{exact:true}).fill("synthetic-correct");
      await a.evaluate(()=>sessionStorage.setItem("fixture-signed-out","1"));
      await submit.click();
      await a.getByRole("heading",{name:"Welcome back"}).waitFor();
      assert.equal(submitted,2);
      assert.deepEqual(await a.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith("repmark-favorites:"))),["repmark-favorites:other-owner"]);
      console.log("PASS confirmed account deletion and scoped device cleanup");
    } finally {await c.close();}
  }

  {
    const {c,a}=await fixture();
    try {
      await a.evaluate(()=>{
        const owner=JSON.parse(localStorage.getItem("sb-127-auth-token")).user.id;
        localStorage.setItem("ai-gym:coach:"+owner,JSON.stringify({messages:[{role:"assistant",content:"## Training fixture\n\n| Exercise | Sets | Reps | Rest |\n|---|---|---|---|\n| Bench press | 3 | 8 | 90 s |"}],saved:[]}));
        localStorage.setItem("ai-gym:nutrition-profile:"+owner,JSON.stringify({form:{goal:"general_fitness",sex:"male",age:28,heightCm:175,weightKg:75,activity:"moderate"},heightUnit:"cm",weightUnit:"kg"}));
      });
      await a.goto(base+"/coach");
      const [coachFile]=await Promise.all([a.waitForEvent("download"),a.getByRole("button",{name:/Download PDF/}).click()]);
      const coachPdf=await readFile(await coachFile.path());
      assert.match(coachPdf.toString("latin1"),/^%PDF-/);
      assert.ok(coachPdf.includes(Buffer.from("Bench press")),"Coach PDF contains the exercise table");
      await a.goto(base+"/nutrition");
      await a.getByRole("button",{name:"Set up targets"}).click();
      await a.getByLabel("Age",{exact:true}).waitFor();
      await a.getByRole("button",{name:"Calculate targets"}).click();
      await a.getByRole("button",{name:"Generate meal plan"}).click();
      const [nutritionFile]=await Promise.all([a.waitForEvent("download"),a.getByRole("button",{name:"Export PDF"}).click()]);
      const nutritionPdf=await readFile(await nutritionFile.path());
      assert.match(nutritionPdf.toString("latin1"),/^%PDF-/);
      assert.ok(nutritionPdf.includes(Buffer.from("Daily target")),"Nutrition PDF contains calorie targets");
      console.log("PASS Coach table and Nutrition plan PDF downloads");
    } finally {await c.close();}
  }

  {
    const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
    try {
      const page=await context.newPage();
      for (const [path,title] of [["signin","Sign in | Repmark"],["register","Create an account | Repmark"]]) {
        await page.goto(base+"/"+path);
        assert.equal(await page.title(),title);
        assert.match(await page.locator('meta[name="robots"]').getAttribute("content"),/noindex/);
        const password=page.getByLabel("Password",{exact:true});
        const show=page.getByRole("button",{name:"Show",exact:true});
        await show.focus();
        const box=await show.boundingBox();
        assert.ok(box && box.width>=44 && box.height>=44,"Password toggle must be easy to tap");
        await page.keyboard.press("Enter");
        assert.equal(await password.getAttribute("type"),"text");
        await page.keyboard.press("Enter");
        assert.equal(await password.getAttribute("type"),"password");
      }
      console.log("PASS sign-in and registration titles and password toggle");
    } finally { await context.close(); }
  }

  {
    const {c,a}=await fixture();
    try{
      await a.goto(base+"/missing-workspace-route");
      await a.getByRole("heading",{name:"Page not found"}).waitFor();
      await a.getByRole("main").getByRole("link",{name:"Workout Log"}).click();
      await a.waitForURL(base+"/workouts");
      console.log("PASS missing workspace route recovery");
      await c.addInitScript(()=>{
        navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException("Fixture camera permission denied","NotAllowedError"));
      });
      await a.goto(base+"/form-coach");
      await a.keyboard.press("Tab");
      await a.getByRole("link",{name:"Skip to main content"}).focus();
      await a.keyboard.press("Enter");
      assert.equal(await a.evaluate(()=>document.activeElement.id),"workspace-main");
      await a.getByRole("button",{name:"Start camera",exact:true}).click();
      await a.getByText("Fixture camera permission denied",{exact:true}).waitFor();
      await a.getByRole("button",{name:"Start camera",exact:true}).waitFor();
      console.log("PASS keyboard skip link and camera permission recovery");
    }finally{await c.close();}
  }

  {
    const {c,device}=await fixture();
    await c.close();
    const routes=["signin","register","dashboard","workouts","nutrition","coach","form-coach","activity","privacy"];
    for (const theme of ["light","dark"]) {
      for (const viewport of [{width:390,height:844},{width:1440,height:900}]) {
        const context=await device();
        try {
          await context.addInitScript(value=>localStorage.setItem("repmark-theme",value),theme);
          const page=await context.newPage();
          await page.setViewportSize(viewport);
          await page.emulateMedia({reducedMotion:"reduce"});
          for (const route of routes) {
            await page.goto(base+"/"+route);
            await page.locator("h1").waitFor();
            await page.waitForTimeout(1000);
            await page.addScriptTag({path:"node_modules/axe-core/axe.min.js"});
            const violations=await page.evaluate(async()=>{
              const result=await window.axe.run({runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa","wcag22aa"]}});
              return result.violations.map(item=>({id:item.id,targets:item.nodes.map(node=>node.target)}));
            });
            assert.deepEqual(violations,[],`${route}: ${theme}, ${viewport.width}px`);
          }
        } finally {await context.close();}
      }
    }
    console.log("PASS 36 settled accessibility scans in both themes and viewport sizes");
  }

}finally{
  await browser?.close();server.kill();
}
