import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { GET as deletionStatus, POST as deleteAccount } from "../src/app/api/account/delete/route.ts";

// This test uses only credentials returned by the local CLI for the runner's
// disposable stack. It never reads application env files or linked projects.
const workdir=process.argv[2];
if(!workdir)throw Error("Pass the disposable Supabase working directory.");
const status=execFileSync("supabase",["status","--workdir",workdir,"--output","env"],{encoding:"utf8",stdio:["ignore","pipe","ignore"]});
const settings=Object.fromEntries(status.split(/\r?\n/).flatMap(line=>{
  const match=line.match(/^([A-Z_]+)="([^"]*)"$/);
  return match?[[match[1],match[2]]]:[];
}));
const origin=new URL(settings.API_URL);
assert.equal(origin.origin,"http://127.0.0.1:54321","The fixture requires the local default Supabase address");
const anon=settings.ANON_KEY??settings.PUBLISHABLE_KEY;
const service=settings.SERVICE_ROLE_KEY??settings.SECRET_KEY;
assert.ok(anon&&service,"Local Supabase CLI keys unavailable");
const client=(key=anon)=>createClient(origin.origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const admin=client(service);
const password=randomUUID()+"-Aa1!";
const replacement=randomUUID()+"-Bb2!";
function data(result,operation){
  assert.ok(!result.error,operation+" failed: "+(result.error?.code??result.error?.message??"unknown"));
  return result.data;
}
async function account(){
  const email="repmark-"+randomUUID()+"@example.com";
  const {user}=data(await admin.auth.admin.createUser({email,password,email_confirm:true}),"create synthetic account");
  const sdk=client();
  data(await sdk.auth.signInWithPassword({email,password}),"sign in");
  return {sdk,user,email};
}
const a=await account(), b=await account();
const second=client();
data(await second.auth.signInWithPassword({email:a.email,password}),"sign in from second client");
const id=randomUUID();
const payload={id,title:"Synthetic recovery fixture",kind:"session",date:"2026-12-28",minutes:18,exercises:[]};
data(await a.sdk.from("workout_log").insert({id,payload,kind:"session",workout_date:payload.date}),"save workout");
assert.deepEqual(data(await second.from("workout_log").select("payload").eq("id",id).single(),"second-client sync").payload,payload);
assert.deepEqual(data(await b.sdk.from("workout_log").select("id").eq("id",id),"second owner isolation"),[]);
for(const account of [a,b]){
  const user_id=account.user.id;
  data(await account.sdk.from("gym_attendance").insert({user_id,visit_date:payload.date}),"mark synthetic attendance");
  data(await account.sdk.from("exercise_progress").insert({user_id,exercise:"pushup",reps:10,duration:60}),"save synthetic Form Trainer total");
  data(await account.sdk.from("meal_plans").insert({
    user_id,target_calories:2000,protein_g:100,carbs_g:265,fats_g:60,meals_count:1,plan:[],
  }),"save synthetic meal plan");
  data(await account.sdk.from("walking_activity").insert({user_id,id:randomUUID(),activity_date:payload.date,scope:"walk",mode:"manual",steps:1200,distance_m:800,duration_ms:720000,step_source:"manual",distance_source:"manual",time_zone:"UTC",walk_details:{title:"Synthetic route",sharedRoute:[{latitude:0,longitude:0,accuracy:5,timestamp:100,segment:1}]}}),"save synthetic walk");
  data(await account.sdk.from("activity_goals").insert({user_id,steps:6000,distance_m:4000}),"save synthetic activity goal");
}
const visitDates=["2026-11-22","2026-12-01","2026-12-20"];
const visitRows=visitDates.map(visit_date=>({user_id:a.user.id,visit_date}));
data(await a.sdk.from("gym_attendance").upsert(visitRows,{onConflict:"user_id,visit_date",ignoreDuplicates:true}),"mark three attendance dates");
for(const removed of [visitDates[1],visitDates[0]]){
  data(await a.sdk.from("gym_attendance").delete().eq("user_id",a.user.id).eq("visit_date",removed),"clear only the selected date");
  const actual=data(await second.from("gym_attendance").select("visit_date").order("visit_date"),"reload visits on second client").map(row=>row.visit_date);
  assert.deepEqual(actual,removed===visitDates[1]?[visitDates[0],visitDates[2],payload.date]:[visitDates[2],payload.date]);
}
assert.equal(data(await b.sdk.from("gym_attendance").select("visit_date"),"other account attendance").length,1);
assert.deepEqual(data(await b.sdk.from("walking_activity").select("id,walk_details").eq("user_id",a.user.id),"walking owner isolation"),[]);
const bucket="profile-photos";
const objectPath=a.user.id+"/"+randomUUID()+".jpg";
// Storage validates the declared MIME type. These deliberately tiny bytes
// exercise object transport and equality without containing a real image.
const bytes=new Uint8Array([255,216,255,217]);
const photos=a.sdk.storage.from(bucket);
data(await photos.upload(objectPath,bytes,{contentType:"image/jpeg"}),"upload synthetic photo");
assert.ok((await b.sdk.storage.from(bucket).download(objectPath)).error,"Other owner must not download a private photo");
const backup=await data(await photos.download(objectPath),"read private photo backup").arrayBuffer();
data(await photos.remove([objectPath]),"remove synthetic photo");
data(await photos.upload(objectPath,backup,{contentType:"image/jpeg"}),"restore private photo bytes");
const restored=await data(await second.storage.from(bucket).download(objectPath),"read restored private photo").arrayBuffer();
assert.deepEqual(new Uint8Array(restored),bytes);
data(await a.sdk.from("profiles").update({avatar_path:objectPath}).eq("id",a.user.id),"link active profile photo");
assert.deepEqual(data(await b.sdk.from("profiles").select("id").eq("id",a.user.id),"profile isolation"),[]);
const recovery=client();
const {properties}=data(await admin.auth.admin.generateLink({type:"recovery",email:a.email}),"make recovery token");
data(await recovery.auth.verifyOtp({type:"recovery",token_hash:properties.hashed_token}),"verify recovery token");
data(await recovery.auth.updateUser({password:replacement}),"reset password");
const {session}=data(await client().auth.signInWithPassword({email:a.email,password:replacement}),"sign in after password reset");
process.env.NEXT_PUBLIC_SUPABASE_URL=origin.origin;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY=anon;
process.env.SUPABASE_SERVICE_ROLE_KEY=service;
process.env.REPMARK_ACCOUNT_DELETION_ENABLED="0";
assert.deepEqual(await deletionStatus().json(),{enabled:false});
process.env.REPMARK_ACCOUNT_DELETION_ENABLED="1";
assert.deepEqual(await deletionStatus().json(),{enabled:true});
const deletionRequest=(password,confirmation="DELETE",token=session.access_token)=>deleteAccount(new Request("http://localhost/api/account/delete",{
  method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
  body:JSON.stringify({password,confirmation}),
}));
assert.equal((await deletionRequest(replacement,"WRONG")).status,400);
assert.equal((await deletionRequest(replacement,"DELETE","invalid")).status,401);
assert.equal((await deletionRequest("wrong-password")).status,403);
assert.deepEqual(new Uint8Array(await data(await second.storage.from(bucket).download(objectPath),"photo retained after denied deletion").arrayBuffer()),bytes);
// Interrupt just before account removal, after photos have already been removed.
const originalFetch=globalThis.fetch;
try {
  globalThis.fetch=async(input,init)=>{
    const request=new Request(input,init);
    if(request.method==="DELETE" && new URL(request.url).pathname===`/auth/v1/admin/users/${a.user.id}`){
      return Response.json({message:"Synthetic interruption"},{status:400});
    }
    return originalFetch(request);
  };
  assert.equal((await deletionRequest(replacement)).status,503);
} finally {globalThis.fetch=originalFetch;}
assert.deepEqual(data(await admin.storage.from(bucket).list(a.user.id),"verify photo removal"),[]);
assert.equal((await deletionRequest(replacement)).status,200);
assert.ok((await client().auth.signInWithPassword({email:a.email,password:replacement})).error,"Deleted account cannot sign in");
const stale= createClient(origin.origin,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+session.access_token}}});
assert.ok((await stale.storage.from(bucket).upload(a.user.id+"/"+randomUUID()+".jpg",bytes,{contentType:"image/jpeg"})).error,"Deleted account cannot upload a new photo");
for(const [table,owner] of [
  ["profiles","id"],["workout_log","user_id"],["gym_attendance","user_id"],
  ["exercise_progress","user_id"],["meal_plans","user_id"],
  ["walking_activity","user_id"],["activity_goals","user_id"],
]){
  assert.deepEqual(data(await admin.from(table).select(owner).eq(owner,a.user.id),"verify cascade in "+table),[]);
  if(table!=="workout_log"){
    assert.equal(data(await b.sdk.from(table).select(owner).eq(owner,b.user.id),"verify second owner retained in "+table).length,1);
  }
}
data(await admin.auth.admin.deleteUser(b.user.id),"delete second synthetic account");
console.log("PASS disposable Supabase Auth recovery, two-client sync, owner isolation, private photo restore, reauthenticated deletion retry and account cascade");
