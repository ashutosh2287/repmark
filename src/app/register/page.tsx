"use client";

import { useState } from "react";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import { setNavigationHint } from "@/lib/client-session";
import { supabase } from "@/lib/supabase";

export default function RegisterPage() {
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [show,setShow]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");

  async function register(event: React.FormEvent) {
    event.preventDefault(); setError(""); setMessage(""); setLoading(true);
    try {
      const { data,error }=await supabase.auth.signUp({email:email.trim(),password,options:{data:{full_name:name.trim()},emailRedirectTo:window.location.origin+"/signin"}});
      if (error) throw error;
      if (data.session && data.user) {
        setNavigationHint(true);
        window.location.replace("/dashboard");
      } else setMessage("Check your inbox for a confirmation link, then sign in.");
    } catch(error) {const text=error instanceof Error?error.message:"Unable to create account.";setError((/failed to fetch|network|connection|temporarily unavailable/i.test(text)||(error instanceof Error && error.name==="AuthRetryableFetchError"))?"Authentication service unavailable. Try again later.":text);}
    finally {setLoading(false);}
  }

  const strength = Number(password.length>=8)+Number(/[A-Z]/.test(password))+Number(/[0-9]/.test(password))+Number(/[^A-Za-z0-9]/.test(password));
  return <AuthShell><h1 className="gym-title">Create your account</h1><p className="gym-subtitle mb-8">Start tracking your training and building a routine.</p>
    {error && <div className="gym-error mb-4" role="alert">{error}</div>}{message && <div className="gym-card gym-auth-status mb-4" role="status">{message}</div>}
    <form onSubmit={register} className="gym-auth-form space-y-5">
      <label className="gym-field">Full name<input required autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label>
      <label className="gym-field">Email address<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>
      <div><div className="gym-field"><label htmlFor="auth-password">Password</label><div className="relative"><input id="auth-password" required type={show?"text":"password"} minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" className="!pr-20"/><button className="gym-password-toggle gym-auth-link" type="button" onClick={()=>setShow(!show)}>{show?"Hide":"Show"}</button></div></div><div className="grid grid-cols-4 gap-1 mt-3">{[1,2,3,4].map(value=><div key={value} className={`gym-strength-segment h-1 rounded-full ${strength>=value?"is-filled bg-orange-500":"bg-zinc-800"}`}/>)}</div><p className="text-xs gym-auth-muted mt-2">Use a longer password with a mix of characters.</p></div>
      <button className="gym-primary w-full !min-h-12" aria-busy={loading} disabled={loading}>{loading?"Creating account…":"Create account"}</button>
    </form>
    <p className="mt-7 text-center text-sm gym-auth-muted">Already registered? <Link className="gym-auth-link font-semibold" href="/signin">Sign in</Link></p>
  </AuthShell>;
}

