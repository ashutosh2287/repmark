"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useSession } from "@supabase/auth-helpers-react";
import { avatarBucket, fitnessSchema, type FitnessProfile } from "@/lib/fitness-profile";
import { supabase } from "@/lib/supabase";

type Profile = { id: string; full_name: string | null; avatar_path: string | null; profile_version: number; fitness_profile: FitnessProfile };
type ProfileUpdate = Partial<Pick<Profile, "full_name" | "avatar_path" | "fitness_profile">>;
const fields = "id,full_name,avatar_path,profile_version,fitness_profile";

function parseProfile(row: Profile): Profile {
  const result = fitnessSchema.safeParse(row.fitness_profile);
  return { ...row, fitness_profile: result.success ? result.data : {} };
}

export type ProfileSection = "Daily movement" | "Account" | "Body details" | "Goals & activity";

const AccountContext = createContext<{
  profile: Profile | null; error: string; photo: string; open: boolean;
  initialSection: ProfileSection; setOpen: (value: boolean, section?:ProfileSection) => void; reload: () => Promise<void>;
  save: (version: number, patch: ProfileUpdate) => Promise<Profile>;
}>(null);

export function useAccountProfile() { return useContext(AccountContext); }

export default function AccountProfile({ children }: { children: ReactNode }) {
  const id = useSession()?.user.id;
  const [row, setRow] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [avatar, setAvatar] = useState<{path:string;url:string} | null>(null);
  const [open,setVisible] = useState(false);
  const [initialSection,setInitialSection]=useState<ProfileSection>("Account");
  function setOpen(value:boolean,section:ProfileSection="Account"){
    if(value)setInitialSection(section);
    setVisible(value);
  }
  const request = useRef(0);
  const profile = row?.id === id ? row : null;
  const path = profile?.avatar_path;

  const reload = useCallback(async () => {
    if (!id) return;
    const latest = ++request.current;
    const {data,error} = await supabase.from("profiles").select(fields).eq("id",id).maybeSingle();
    if (request.current !== latest) return;
    if (error || !data) { setError("Could not load your account profile. Try again."); return; }
    const fresh = parseProfile(data as Profile);
    setRow(current=>current?.id===id && current.profile_version>=fresh.profile_version ? current : fresh);
    setError("");
  },[id]);

  useEffect(()=>{
    const invalidate=()=>{request.current++;};
    void reload();
    window.addEventListener("focus",reload);
    return ()=>{invalidate();window.removeEventListener("focus",reload);};
  },[reload]);

  useEffect(()=>{
    if (!path) return;
    let canceled = false;
    let url: string;
    void supabase.storage.from(avatarBucket).download(path).then(({data})=>{
      if (canceled || !data) return;
      url=URL.createObjectURL(data);
      setAvatar({path,url});
    });
    return ()=>{ canceled=true; if(url) URL.revokeObjectURL(url); };
  },[path]);

  async function save(version: number, patch: ProfileUpdate) {
    if (!id) throw new Error("Sign in to save your profile.");
    const {data,error} = await supabase.from("profiles").update({...patch,profile_version:version+1,updated_at:new Date().toISOString()})
      .eq("id",id).eq("profile_version",version).select(fields).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      await reload();
      throw new Error("Your profile changed on another device. Reload the saved details before trying again.");
    }
    request.current++;
    const saved = parseProfile(data as Profile);
    setRow(current=>current?.id===id && current.profile_version>saved.profile_version ? current : saved);
    setError("");
    return saved;
  }

  return <AccountContext.Provider value={{profile,error,photo:path && avatar?.path===path ? avatar.url : "",open,setOpen,initialSection,reload,save}}>{children}</AccountContext.Provider>;
}
