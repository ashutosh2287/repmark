"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useSession } from "@supabase/auth-helpers-react";
import { supabase } from "@/lib/supabase";
import { LoadingDots } from "@/components/MotionEffects";

export default function ProfileCard({ onClose }: { onClose: () => void }) {
  const session = useSession();
  const user = session?.user;
  const dialog = useRef<HTMLDialogElement>(null);
  const reducedMotion = useReducedMotion();
  const [name, setName] = useState(user?.user_metadata.full_name || "");
  const [storedName, setStoredName] = useState(name);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const userId = user?.id;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  useEffect(() => {
    if (!userId) { setLoading(false); return; }
    let active = true;
    void (async () => {
      const { data, error } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
      if (!active) return;
      if (error) setError("Couldn't load profile details. " + error.message);
      if (data?.full_name) { setName(data.full_name); setStoredName(data.full_name); }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [userId]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!userId || saving || loading) return;
    const trimmed = name.trim();
    if (!trimmed) { setError("Enter your display name."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const { data, error: profileError } = await supabase.from("profiles")
        .update({ full_name: trimmed, updated_at: new Date().toISOString() })
        .eq("id", userId).select("id").maybeSingle();
      if (profileError) throw profileError;
      if (!data) throw new Error("Your profile record could not be updated.");
      const { error: authError } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
      if (authError) throw authError;
      setStoredName(trimmed); setName(trimmed);
      setMessage("Profile updated.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to update your profile. Please try again.");
    } finally { setSaving(false); }
  }

  return <motion.dialog
    ref={dialog}
    className="gym-profile-dialog"
    aria-labelledby="profile-heading"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    initial={reducedMotion ? false : { opacity: 0, x: 42 }}
    animate={{ opacity: 1, x: 0 }}
    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 42 }}
    transition={{ duration: reducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
  >
    <div className="gym-profile-panel">
      <header className="flex items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <h2 id="profile-heading" className="text-xl font-bold">My profile</h2>
        <button type="button" className="gym-secondary !min-h-9 !px-3" aria-label="Close profile" onClick={onClose}>×</button>
      </header>
      <div className="flex items-center gap-4 py-6">
        <motion.span initial={reducedMotion ? false : { scale: .88 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }} className="gym-profile-avatar" aria-hidden="true">{(storedName || user?.email || "A").slice(0,1).toUpperCase()}</motion.span>
        <div className="min-w-0">
          <h3 className="text-lg font-bold break-words">{storedName || "Athlete"}</h3>
          <p className="text-sm text-zinc-400 break-all">{user?.email || "Email unavailable"}</p>
        </div>
      </div>
      {error && <div className="gym-error mb-4" role="alert">{error}</div>}
      {message && <div className="gym-feedback-enter rounded-lg border border-emerald-700 bg-emerald-950/30 text-emerald-300 p-3 mb-4 text-sm" role="status">✓ {message}</div>}
      {loading ? <div className="text-zinc-400 flex items-center gap-3"><LoadingDots/> Loading profile…</div> : <form onSubmit={save} className="space-y-4">
        <label className="gym-field">Display name<input required maxLength={80} autoComplete="name" value={name} onChange={event => {setName(event.target.value);setMessage("");}}/></label>
        <label className="gym-field">Email address<input value={user?.email || ""} readOnly className="opacity-75"/></label>
        <div className="rounded-lg border border-zinc-800 px-3 py-3">
          <p className="text-xs text-zinc-400">Member since</p>
          <p className="text-sm font-semibold mt-1">{user?.created_at ? new Date(user.created_at).toLocaleDateString(undefined,{month:"long",day:"numeric",year:"numeric"}) : "—"}</p>
        </div>
        <button className="gym-primary w-full" disabled={saving || !name.trim() || (name.trim() === storedName && !error)} aria-busy={saving}>{saving ? "Saving…" : "Save profile"}</button>
      </form>}
    </div>
  </motion.dialog>;
}
