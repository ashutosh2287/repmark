"use client";

import { apiFetch } from "@/lib/api-fetch";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { useSession } from "@supabase/auth-helpers-react";
import { useAccountProfile, type ProfileSection } from "@/components/AccountProfile";
import { AttendanceSyncStatus, useAttendance } from "@/components/AttendanceProvider";
import DailyMovement from "./DailyMovement";
import GymAttendance from "@/components/GymAttendance";
import GoalPicker from "@/components/GoalPicker";
import { activityLabels, avatarBucket, fitnessSchema, readLegacyNutrition, type FitnessProfile } from "@/lib/fitness-profile";
import { normalizeGoals, nutritionGoalLabels, usesGoalWeight } from "@/lib/nutrition";
import { supabase } from "@/lib/supabase";

const kgPerPound = .45359237;
const number = (value: string) => value === "" ? undefined : Number(value);
const rounded = (value: number) => Math.round(value*100)/100;

async function resizePhoto(file: File) {
  if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/.test(file.type) || file.size > 12*1024*1024) {
    throw new Error("Choose a photo up to 12 MB. JPEG, PNG and WebP work on most phones.");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.width,image.height);
    const canvas = document.createElement("canvas");
    canvas.width=canvas.height=384;
    const context = canvas.getContext("2d");
    if (!context || !side) throw new Error("This photo could not be read.");
    context.fillStyle="#fff";
    context.fillRect(0,0,384,384);
    context.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,384,384);
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(new Error("Could not prepare this photo.")),"image/jpeg",.85));
  } catch {
    throw new Error("Could not open this photo. Try a JPEG or PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}



export default function ProfileCard({ onClose, onSignOut,onClearDevice,onDeleted }: { onClose: () => void; onSignOut: () => Promise<void>; onClearDevice:()=>Promise<void>; onDeleted:()=>Promise<void> }) {
  const session = useSession();
  const user = session?.user;
  const {profile,photo,initialSection,error:loadError,reload,save} = useAccountProfile();
  const {visits,mark} = useAttendance();
  const dialog = useRef<HTMLDialogElement>(null);
  const reducedMotion = useReducedMotion();
  const [section,setSection] = useState<ProfileSection>(initialSection);
  const [name,setName] = useState("");
  const [fitness,setFitness] = useState<FitnessProfile>({});
  const [version,setVersion] = useState<number | null>(null);
  const [picture,setPicture] = useState<Blob | null | undefined>();
  const [preview,setPreview] = useState("");
  const [preparing,setPreparing] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [saved,setSaved] = useState("");
  const [deletionAvailable,setDeletionAvailable] = useState(false);
  const [deletionPassword,setDeletionPassword] = useState("");
  const [deletionConfirmation,setDeletionConfirmation] = useState("");
  const [legacy,setLegacy] = useState<ReturnType<typeof readLegacyNutrition>>(null);
  const [legacyGoals,setLegacyGoals] = useState<FitnessProfile["goals"]>();
  const profileChanged = profile && version !== null && profile.profile_version !== version;

  useEffect(()=>{
    const controller = new AbortController();
    void apiFetch("/api/account/delete",{cache:"no-store",signal:controller.signal})
      .then(response=>response.ok ? response.json() : null)
      .then(data=>setDeletionAvailable(data?.enabled===true)).catch(()=>undefined);
    return ()=>controller.abort();
  },[]);

  async function deleteAccount(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !deletionAvailable || deletionConfirmation!=="DELETE") return;
    setBusy(true);setSaved("");setError("");
    try {
      const response=await apiFetch("/api/account/delete",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
        body:JSON.stringify({password:deletionPassword,confirmation:deletionConfirmation}),
      });
      const result=await response.json();
      if (!response.ok || result.deleted!==true) throw Error(result.error || "Could not delete account.");
      setDeletionPassword("");
      await onDeleted();
    } catch (failure) {
      setError(failure instanceof Error?failure.message:"Deletion could not finish. Try again.");
    } finally {setBusy(false);}
  }

  function loadDraft() {
    if (!profile) return;
    setName(profile.full_name ?? "");
    setFitness(profile.fitness_profile);
    setVersion(profile.profile_version);
    setPicture(undefined);
    setError("");
    setSaved("");
  }

  useEffect(()=>{
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{document.body.style.overflow=overflow;if(element.open)element.close();};
  },[]);

  useEffect(()=>{
    if (!profile || version !== null) return;
    setName(profile.full_name ?? "");
    setFitness(profile.fitness_profile);
    setVersion(profile.profile_version);
  },[profile,version]);

  useEffect(()=>{
    if (!user) return;
    setLegacy(readLegacyNutrition(user.id));
    let cached;
    try { cached=JSON.parse(localStorage.getItem("ai-gym:coach:"+user.id+":profile")??"null"); } catch {}
    const remote=user.user_metadata.training_profile;
    const prior=cached && (!remote || cached.updatedAt > remote.updatedAt) ? cached : remote;
    setLegacyGoals(prior ? normalizeGoals(prior.goals ?? prior.goal) : undefined);
  },[user]);

  useEffect(()=>{
    if (!picture) {setPreview("");return;}
    const url=URL.createObjectURL(picture);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[picture]);

  function change<K extends keyof FitnessProfile>(key: K, value: FitnessProfile[K]) {
    setFitness(current=>({...current,[key]:value}));
    setSaved("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile || version === null || !user || busy || preparing || profileChanged) return;
    if (!name.trim()) {setSection("Account");setError("Enter a display name.");return;}
    const checked=fitnessSchema.safeParse(fitness);
    if (!checked.success) {
      const field=checked.error.issues[0].path[0];
      setSection(["age","heightCm","weightKg"].includes(String(field))?"Body details":"Goals & activity");
      setError("Check the highlighted section. Age must be 18–100, height 100–250 cm, and weight 30–300 kg.");
      return;
    }
    if (checked.data.goals?.includes("weight_goal") && checked.data.goalWeightKg===undefined) {
      setSection("Goals & activity");
      setError("Enter a target weight for your weight goal.");
      return;
    }
    setBusy(true);setError("");setSaved("");
    const bucket=supabase.storage.from(avatarBucket);
    let upload: string | undefined;
    try {
      if (picture) {
        const target=user.id+"/"+crypto.randomUUID()+".jpg";
        const {error}=await bucket.upload(target,picture,{contentType:"image/jpeg"});
        if (error) throw new Error(error.message);
        upload=target;
      }
      const avatarPath=upload ?? (picture===null ? null : profile.avatar_path);
      const result=await save(version,{full_name:name.trim(),fitness_profile:checked.data,avatar_path:avatarPath});
      setVersion(result.profile_version);
      setPicture(undefined);
      const changes=[];
      if(name.trim()!==profile.full_name)changes.push("display name");
      if(avatarPath!==profile.avatar_path)changes.push("profile photo");
      if(JSON.stringify(checked.data)!==JSON.stringify(profile.fitness_profile))changes.push("training details");
      setSaved(changes.length ? "Saved your "+changes.join(" and ")+".":"Profile saved.");
      if (profile.avatar_path && profile.avatar_path!==avatarPath) {
        const {error}=await bucket.remove([profile.avatar_path]);
        if (error) setSaved("Profile saved. The previous photo could not be removed from private storage.");
      }
    } catch (error) {
      if (upload) void bucket.remove([upload]); // The storage policy protects whichever photo is currently attached.
      setError(error instanceof Error ? error.message : "Could not save your profile.");
    } finally {setBusy(false);}
  }

  const heightUnit=fitness.heightUnit??"cm";
  const weightUnit=fitness.weightUnit??"kg";
  const displayWeight=(value?:number)=>value===undefined?"":rounded(value/(weightUnit==="lb"?kgPerPound:1));
  const photoUrl=preview || (picture===null?"":photo);
  const havePrior=!!(legacy || legacyGoals?.some(goal=>goal!=="general_fitness"));

  return <motion.dialog ref={dialog} className="gym-profile-dialog" aria-labelledby="profile-heading"
    onCancel={event=>{event.preventDefault(); if(!busy)onClose();}} onClick={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}
    initial={reducedMotion?false:{opacity:0,x:36}} animate={{opacity:1,x:0}} exit={{opacity:0,x:reducedMotion?0:36}} transition={{duration:reducedMotion?0:.23}}>
    <div className="gym-profile-panel">
      <header className="gym-profile-header">
        <h2 id="profile-heading" className="text-xl font-bold">My profile</h2>
        <button type="button" className="gym-secondary" aria-label="Close profile" disabled={busy} onClick={onClose}>×</button>
      </header>
      <nav className="gym-profile-tabs" aria-label="Profile sections">
        {(["Account","Daily movement","Body details","Goals & activity"] as const).map(item=><button type="button" className={section===item?"gym-primary":"gym-secondary"} aria-pressed={section===item} key={item} onClick={()=>setSection(item)}>{item}</button>)}
      </nav>
      {loadError && <div className="gym-error" role="alert">{loadError} <button type="button" className="gym-secondary" onClick={()=>void reload()}>Retry</button></div>}
      {profileChanged && <div className="gym-error" role="alert">A newer profile is available. <button type="button" className="gym-secondary" onClick={loadDraft}>Reload saved details</button></div>}
      {error && <p className="gym-error" role="alert">{error}</p>}
      {saved && <p className="gym-subtitle" role="status">{saved}</p>}
      {!profile && !loadError && <p role="status">Loading profile…</p>}
      {section==="Daily movement" && user && <DailyMovement key={user.id} userId={user.id}/>}
      {section!=="Daily movement" && profile && <form onSubmit={submit} className="gym-profile-form">
        {section==="Account" && <>
          <div className="gym-profile-identity">
            <span className="gym-profile-avatar" aria-hidden="true">{photoUrl ? <AvatarPhoto src={photoUrl}/> : (name||user?.email||"A")[0].toUpperCase()}</span>
            <div className="min-w-0"><strong className="block break-words">{name||"Athlete"}</strong><p className="gym-subtitle break-all">{user?.email}</p></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="gym-secondary cursor-pointer"><input className="sr-only" type="file" accept="image/*" disabled={preparing||busy} onChange={async event=>{
              const file=event.target.files?.[0]; event.target.value="";
              if(!file)return;
              setPreparing(true);setError("");setSaved("");
              try {setPicture(await resizePhoto(file));} catch(error) {setError((error as Error).message);} finally {setPreparing(false);}
            }}/>{preparing?"Preparing photo…":photoUrl?"Replace photo":"Add profile photo"}</label>
            {!!photoUrl && <button type="button" className="gym-secondary" disabled={preparing||busy} onClick={()=>{setPicture(null);setSaved("");}}>Remove photo</button>}
          </div>
          <label className="gym-field">Display name<input maxLength={80} autoComplete="name" value={name} onChange={event=>{setName(event.target.value);setSaved("");}}/></label>
        </>}
        {section==="Body details" && <>
          <div className="gym-profile-grid">
            <label className="gym-field">Current age<input type="number" inputMode="numeric" min={18} max={100} value={fitness.age??""} onChange={e=>change("age",number(e.target.value))}/></label>
            <label className="gym-field">Sex for nutrition<select value={fitness.sex??""} onChange={e=>change("sex",e.target.value as FitnessProfile["sex"]||undefined)}><option value="">Choose an option</option><option value="female">Female</option><option value="male">Male</option><option value="other">Unspecified</option></select></label>
            <label className="gym-field">Height ({heightUnit})<input type="number" inputMode="decimal" step="any" value={fitness.heightCm===undefined?"":rounded(fitness.heightCm/(heightUnit==="in"?2.54:1))} onChange={e=>change("heightCm",e.target.value===""?undefined:Number(e.target.value)*(heightUnit==="in"?2.54:1))}/></label>
            <label className="gym-field">Height unit<select value={heightUnit} onChange={e=>change("heightUnit",e.target.value as typeof heightUnit)}><option value="cm">Centimeters</option><option value="in">Inches</option></select></label>
            <label className="gym-field">Current weight ({weightUnit})<input type="number" inputMode="decimal" step="any" value={displayWeight(fitness.weightKg)} onChange={e=>change("weightKg",e.target.value===""?undefined:Number(e.target.value)*(weightUnit==="lb"?kgPerPound:1))}/></label>
            <label className="gym-field">Weight unit<select value={weightUnit} onChange={e=>change("weightUnit",e.target.value as typeof weightUnit)}><option value="kg">Kilograms</option><option value="lb">Pounds</option></select></label>
          </div>
        </>}
        {section==="Goals & activity" && <>
          <GoalPicker label="Current goals" value={fitness.goals??[]} onChange={goals=>{setFitness(current=>({...current,goals,...(!usesGoalWeight(goals)?{goalWeightKg:undefined,goalWeeks:undefined}:{})}));setSaved("");}}/>
          <label className="gym-field">Typical daily activity<select value={fitness.activity??""} onChange={e=>change("activity",e.target.value as FitnessProfile["activity"]||undefined)}><option value="">Choose an activity level</option>{Object.entries(activityLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
          <div className="flex flex-wrap gap-2"><Link className="gym-secondary" href="/dashboard" onClick={onClose}>View recorded activity</Link><Link className="gym-secondary" href="/nutrition" onClick={onClose}>View nutrition targets</Link></div>
          {usesGoalWeight(fitness.goals??[]) && <div className="gym-profile-grid">
            <label className="gym-field">Target weight ({weightUnit})<input type="number" inputMode="decimal" step="any" value={displayWeight(fitness.goalWeightKg)} onChange={e=>change("goalWeightKg",e.target.value===""?undefined:Number(e.target.value)*(weightUnit==="lb"?kgPerPound:1))}/></label>
            <label className="gym-field">Target timeframe (weeks)<input type="number" inputMode="numeric" min={1} max={104} value={fitness.goalWeeks??""} onChange={e=>change("goalWeeks",number(e.target.value))}/></label>
          </div>}
        </>}
        {section!=="Account" && havePrior && !Object.keys(profile.fitness_profile).length && <details className="gym-profile-previous">
          <summary>Review previous settings</summary>
          {legacy && <div><p>{legacy.goals?.map(goal=>nutritionGoalLabels[goal]).join(", ") || "Previous nutrition measurements and activity"}</p>
            <button type="button" className="gym-secondary" onClick={()=>setFitness(current=>({...legacy,...Object.fromEntries(Object.entries(current).filter(([,value])=>value!==undefined))}))}>Fill blanks from Nutrition</button></div>}
          {legacyGoals && <div><p>Coach goals · {legacyGoals.map(goal=>nutritionGoalLabels[goal]).join(", ")}</p>
            <button type="button" className="gym-secondary" onClick={()=>change("goals",legacyGoals)}>Use Coach goals</button></div>}
        </details>}
        <div className="gym-profile-save"><button type="submit" className="gym-primary w-full" disabled={busy||preparing||!!profileChanged||version===null} aria-busy={busy}>{busy?"Saving…":"Save changes"}</button></div>
      </form>}
      {section==="Account" && <><GymAttendance visits={visits} onMark={day=>{void mark(day).then(opened=>{if(opened)onClose();});}} compact/><AttendanceSyncStatus/><div className="space-y-2"><h3 className="font-semibold">Your data</h3><div className="flex flex-wrap gap-2"><Link href="/privacy" className="gym-secondary" onClick={onClose}>Privacy and data controls</Link><Link href="/workouts" className="gym-secondary" onClick={onClose}>Export from Workout Log</Link><button type="button" className="gym-secondary" disabled={busy} onClick={async()=>{
        setBusy(true);try{await onClearDevice();}catch{setError("Could not sign out or clear this device. Try again.");}finally{setBusy(false);}
      }}>Clear this device and sign out</button></div></div><div className="gym-profile-signout"><button type="button" className="gym-secondary" disabled={busy} onClick={async()=>{
        setBusy(true);try {await onSignOut();} catch {setError("Could not sign out. Try again.");} finally {setBusy(false);}
      }}>Sign out</button></div>{deletionAvailable && <details className="gym-profile-previous">
        <summary>Delete account</summary>
        <form onSubmit={deleteAccount} className="space-y-3 mt-3">
          <p className="text-sm text-zinc-400">Permanently delete your account, synced fitness records, photos, and data on this device. Export anything you want to keep first. Other devices and provider backups may retain data temporarily.</p>
          <label className="gym-field">Current password<input required type="password" autoComplete="current-password" value={deletionPassword} onChange={event=>setDeletionPassword(event.target.value)} disabled={busy}/></label>
          <label className="gym-field">Type DELETE to confirm<input required autoComplete="off" value={deletionConfirmation} onChange={event=>setDeletionConfirmation(event.target.value)} disabled={busy}/></label>
          <button className="gym-secondary" disabled={busy||!deletionPassword||deletionConfirmation!=="DELETE"} aria-busy={busy}>{busy?"Deleting…":"Permanently delete account"}</button>
        </form>
      </details>}</>}
    </div>
  </motion.dialog>;
}

export function AvatarPhoto({src}:{src:string}) {
  // Object URLs come from the authenticated storage download or this device's preview.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="gym-account-photo" src={src} alt=""/>;
}
