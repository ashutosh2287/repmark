"use client";

import AnimatedSelect from "@/components/AnimatedSelect";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadingDots } from "@/components/MotionEffects";
import CoachAnswer from "@/components/CoachAnswer";
import { useSession } from "@supabase/auth-helpers-react";
import { supabase } from "@/lib/supabase";
import { useAccountProfile } from "@/components/AccountProfile";
import { normalizeGoals, nutritionGoalLabels, type NutritionGoal } from "@/lib/nutrition";

type Message = { role: "user" | "assistant"; content: string; profileVersion?: number };
type Saved = { title: string; content: string; profileVersion?: number };
type TrainingProfile = { goals: NutritionGoal[]; level: string; equipment: string; updatedAt: number };

const levels = ["Beginner", "Intermediate", "Advanced"];
const equipmentOptions = ["Gym equipment", "Dumbbells", "Resistance bands", "Bodyweight only"];
const defaultProfile: TrainingProfile = { goals: ["general_fitness"], level: levels[0], equipment: equipmentOptions[0], updatedAt: 0 };
const profileWrites = new Map<string, Promise<void>>();

function readTrainingProfile(value: unknown): TrainingProfile | null {
  if (!value || typeof value !== "object") return null;
  const profile = value as TrainingProfile & { goal?: string };
  if (!levels.includes(profile.level) || !equipmentOptions.includes(profile.equipment)) return null;
  return { goals: normalizeGoals(profile.goals?.length ? profile.goals : profile.goal), level: profile.level, equipment: profile.equipment, updatedAt: Number.isFinite(profile.updatedAt) ? profile.updatedAt : 0 };
}

const suggestions = ["Build a 3-day full-body workout", "Create a home workout without equipment", "Help me structure a strength training week"];

export default function HomeClient() {
  const session = useSession();
  const {profile:account,setOpen} = useAccountProfile();
  const [profile, setProfile] = useState(defaultProfile);
  const profileRef = useRef(defaultProfile);
  const [profileStatus, setProfileStatus] = useState<"saved" | "saving" | "local">("saved");
  const [localCoach,setLocalCoach] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [readyKey, setReadyKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const chatScroll = useRef<HTMLDivElement>(null);
  const followTail = useRef(true);
  const userId=session?.user.id;
  const remoteProfile=session?.user.user_metadata.training_profile;
  const storageKey = userId ? "ai-gym:coach:" + userId : "";
  const preferenceKey = storageKey + ":profile";

  const syncProfile=useCallback((next:TrainingProfile,userId:string)=>{
    setProfileStatus("saving");
    const pending = profileWrites.get(userId) || Promise.resolve();
    const write = pending.catch(() => {}).then(async () => {
      if (profileRef.current.updatedAt !== next.updatedAt) return;
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id !== userId) return;
      const current = readTrainingProfile(data.session.user.user_metadata.training_profile);
      if (current && current.updatedAt > next.updatedAt) {
        if (profileRef.current.updatedAt === next.updatedAt) {
          profileRef.current = current;
          setProfile(current);
          try { localStorage.setItem(preferenceKey, JSON.stringify(current)); } catch { /* The account has the latest profile. */ }
          setProfileStatus("saved");
        }
        return;
      }
      const { error } = await supabase.auth.updateUser({ data: { training_profile: next } });
      if (error) throw error;
      if (profileRef.current.updatedAt === next.updatedAt) setProfileStatus("saved");
    }).catch(() => {
      if (profileRef.current.updatedAt === next.updatedAt) setProfileStatus("local");
    });
    profileWrites.set(userId, write);
    void write.finally(() => { if (profileWrites.get(userId) === write) profileWrites.delete(userId); });
  },[preferenceKey]);

  function changeProfile<K extends "goals" | "level" | "equipment">(key: K, value: TrainingProfile[K]) {
    if (!session || !storageKey || JSON.stringify(profileRef.current[key]) === JSON.stringify(value)) return;
    const next = { ...profileRef.current, [key]: value, updatedAt: Math.max(Date.now(), profileRef.current.updatedAt + 1) };
    profileRef.current = next;
    setProfile(next);
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)); } catch { /* Account sync still saves preferences. */ }
    syncProfile(next, session.user.id);
  }

  useEffect(() => {
    if (!storageKey) return;
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || "{}");
      setMessages(data.messages || []);
      setSaved(data.saved || []);
    } catch { setMessages([]); setSaved([]); }
    setReadyKey(storageKey);
    return () => controller.current?.abort();
  },[storageKey]);

  useEffect(()=>{
    if(!userId)return;
    let local: TrainingProfile | null = null;
    try { local = readTrainingProfile(JSON.parse(localStorage.getItem(preferenceKey) || "null")); } catch { /* Account profile remains available. */ }
    const remote = readTrainingProfile(remoteProfile);
    const latest = local && (!remote || local.updatedAt > remote.updatedAt) ? local : remote || defaultProfile;
    profileRef.current = latest;
    setProfile(latest);
    try { localStorage.setItem(preferenceKey, JSON.stringify(latest)); } catch { /* Account sync remains available. */ }
    if (latest === local && latest.updatedAt > (remote?.updatedAt || 0)) syncProfile(latest,userId);
    else setProfileStatus("saved");
  },[preferenceKey,remoteProfile,syncProfile,userId]);

  useEffect(() => {
    if (readyKey === storageKey && storageKey && !loading) localStorage.setItem(storageKey, JSON.stringify({ messages, saved }));
  }, [readyKey, storageKey, loading, messages, saved]);

  useEffect(() => {
    const container = chatScroll.current;
    if (followTail.current && container) container.scrollTop = container.scrollHeight;
  }, [messages]);

  async function send(text: string) {
    if (!text.trim() || !session || loading || readyKey !== storageKey) return;
    followTail.current = true;
    const { level, equipment, updatedAt } = profileRef.current;
    const goals = account?.fitness_profile.goals ?? profileRef.current.goals;
    const profileVersion = updatedAt+(account?.fitness_profile.goals ? account.profile_version+1 : 0);
    const next: Message[] = [...messages, { role: "user", content: text.trim(), profileVersion }];
    const contextMessages = next.filter(message => message.profileVersion === profileVersion).slice(-12).map(({ role, content }) => ({ role, content }));
    setMessages([...next, { role: "assistant", content: "", profileVersion }]);
    setInput(""); setError(""); setLoading(true);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const response = await fetch(localCoach ? "/api/model-preview/coach" : "/api/groq/stream", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ messages: contextMessages, context: { goals: goals.map(goal => nutritionGoalLabels[goal]), level, equipment } }), signal: abort.signal,
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "The coach is temporarily unavailable.");
      }
      if (!response.body) throw new Error("The coach returned no response.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "", content = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.error) throw new Error(event.error);
          if (event.delta) {
            content += event.delta;
            setMessages([...next, { role: "assistant", content, profileVersion }]);
          }
        }
      }
      if (!content) throw new Error("The coach returned an empty response.");
    } catch (error) {
      setMessages(current => current.filter(message => message.content.length > 0));
      if (!abort.signal.aborted) setError(error instanceof Error ? error.message : "Something went wrong.");
    } finally { setLoading(false); }
  }

  function saveAnswer({ content, profileVersion }: Message) {
    if (!content || saved.some(item => item.content === content)) return;
    setSaved(current => [{ title: content.split("\n").find(line => line.trim())?.replace(/[#*]/g,"").slice(0,70) || "Workout plan", content, profileVersion }, ...current]);
  }

  return <div className="space-y-6">
    <div><h1 className="gym-title">AI Coach</h1><p className="gym-subtitle">Get personalized workout ideas and training guidance.</p></div>
    <div className="grid xl:grid-cols-[minmax(0,1fr)_300px] gap-4">
      <section className="gym-coach-shell gym-card flex flex-col"><div className="flex items-center justify-between gap-3 border-b border-zinc-800 pb-4"><div><h2>Coach conversation</h2>{process.env.NODE_ENV === "development" ? <label className="text-xs">Answer provider <AnimatedSelect label="Answer provider" disabled={loading} value={localCoach ? "local" : "groq"} onValueChange={selectedValue =>setLocalCoach(selectedValue==="local")}><option value="groq">Groq</option><option value="local">Repmark Coach · local preview</option></AnimatedSelect></label> : <p className="text-xs text-zinc-400 mt-1">Powered by Groq</p>}</div><button disabled={loading} className="gym-secondary" onClick={()=>{setMessages([]);setError("");}}>New chat</button></div>
        <div ref={chatScroll} className="gym-coach-scroll flex-1 grid content-start gap-3 min-h-60 max-h-[70vh] overflow-y-auto py-3 sm:py-5 pr-1 min-w-0" onScroll={event => {
          const element = event.currentTarget;
          followTail.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100;
        }}>
          {messages.length === 0 ? (
            <div className="text-center py-5 sm:py-12">
              <span className="text-orange-400 text-4xl">✦</span>
              <h3 className="text-xl font-bold mt-4">What are we training today?</h3>
              <p className="text-zinc-400 text-sm mt-2">Choose a suggestion or ask a question.</p>
              <div className="grid gap-2 max-w-sm mx-auto mt-5">
                {suggestions.map(text => <button key={text} onClick={() => send(text)} className="gym-secondary gym-chat-suggestion text-left">{text}</button>)}
              </div>
            </div>
          ) : messages.map((message,index) => (
            <div key={index} className={`gym-chat-bubble rounded-xl p-3 sm:p-4 min-w-0 ${message.role === "user" ? "max-w-[85%] bg-orange-950/70 border border-orange-800 self-end justify-self-end" : "w-full bg-zinc-900 border border-zinc-800"}`}>
              <p className="text-xs font-semibold text-orange-300 mb-3">{message.role === "user" ? "You" : "AI Coach"}</p>
              {message.role === "user" ? <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.content}</p> : message.content ? (
                <CoachAnswer content={message.content} streaming={loading && index === messages.length-1} saved={saved.some(item => item.content === message.content)} onSave={() => saveAnswer(message)}/>
              ) : (
                <div className="flex items-center gap-2 text-zinc-400 text-sm"><LoadingDots label="Coach is thinking"/> Thinking…</div>
              )}
            </div>
          ))}
        </div>
        {error && <div className="gym-error mb-3" role="alert">{error}</div>}
        <form className="gym-coach-composer flex gap-2 items-end border-t border-zinc-800 pt-4" onSubmit={e=>{e.preventDefault();void send(input);}}><label className="gym-field flex-1"><span className="sr-only">Ask the coach</span><textarea rows={2} value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask about your next workout…" maxLength={2000}/></label>{loading ? <button type="button" className="gym-secondary" onClick={()=>controller.current?.abort()}>Stop</button> : <button className="gym-primary" disabled={!input.trim()}>Send ↑</button>}</form>
      </section>
      <div className="space-y-4"><details className="gym-card gym-disclosure"><summary>Your training profile</summary><div className="space-y-4 mt-4"><p className="gym-subtitle">{(account?.fitness_profile.goals ?? profile.goals).map(goal=>nutritionGoalLabels[goal]).join(" · ")}</p><button type="button" className="gym-secondary" onClick={()=>setOpen(true,"Goals & activity")}>Edit goals in profile</button><label className="gym-field">Experience<AnimatedSelect label="Experience" disabled={readyKey !== storageKey} value={profile.level} onValueChange={selectedValue =>changeProfile("level",selectedValue)}>{levels.map(value=><option key={value}>{value}</option>)}</AnimatedSelect></label><label className="gym-field">Equipment<AnimatedSelect label="Equipment" disabled={readyKey !== storageKey} value={profile.equipment} onValueChange={selectedValue =>changeProfile("equipment",selectedValue)}>{equipmentOptions.map(value=><option key={value}>{value}</option>)}</AnimatedSelect></label>
        <p role="status" className="text-xs text-zinc-400">{profileStatus === "saving" ? "Saving preferences…" : profileStatus === "local" ? "Saved on this device. Account sync failed." : "✓ Saved preferences apply to your next reply."}</p>
        {profileStatus === "local" && <button type="button" className="gym-secondary w-full" onClick={() => session && syncProfile(profileRef.current, session.user.id)}>Retry sync</button>}
      </div></details>
        <details className="gym-card gym-disclosure"><summary>Saved responses</summary><div className="mt-3 space-y-2">{saved.length===0?<p className="text-sm text-zinc-400">Save a useful response to revisit it here.</p>:saved.map((item,index)=><div key={index} className="gym-saved-item flex items-center gap-2"><button type="button" className="gym-secondary flex-1 !justify-start text-left" onClick={()=>{setMessages(current=>[...current,{role:"assistant",content:item.content,profileVersion:item.profileVersion}]);}}>{item.title}</button><button className="text-sm text-zinc-400" aria-label="Remove saved response" onClick={()=>setSaved(current=>current.filter((_,i)=>i!==index))}>×</button></div>)}</div></details>
      </div>
    </div>
  </div>;
}



