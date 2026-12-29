"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import { setNavigationHint } from "@/lib/client-session";
import { supabase } from "@/lib/supabase";

export default function SignInPage() {
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [show,setShow]=useState(false);
  const [mode,setMode]=useState<"signin"|"forgot"|"reset">("signin");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");

  useEffect(()=>{
    if (window.location.hash.includes("type=recovery")) setMode("reset");
    const { data }=supabase.auth.onAuthStateChange(event=>{if(event==="PASSWORD_RECOVERY")setMode("reset");});
    return ()=>data.subscription.unsubscribe();
  },[]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();setLoading(true);setError("");setMessage("");
    try {
      if(mode==="forgot"){
        const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin+"/signin"});
        if(error)throw error;
        setMessage("If the account exists, check your inbox for a recovery link.");
      } else if(mode==="reset"){
        const {error}=await supabase.auth.updateUser({password});
        if(error)throw error;
        await supabase.auth.signOut();
        setPassword("");setMode("signin");setMessage("Password updated. Sign in with your new password.");
      } else {
        const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error)throw error;
        if(!data.session)throw Error("Your session could not be established. Try again.");
        setNavigationHint(true);
        window.location.replace("/dashboard");
      }
    } catch(error){const text=error instanceof Error?error.message:"Unable to complete authentication.";setError((/failed to fetch|network|connection|temporarily unavailable/i.test(text)||(error instanceof Error && error.name==="AuthRetryableFetchError"))?"Authentication service unavailable. Try again later.":text);}
    finally{setLoading(false);}
  }

  function changeMode(next: "signin"|"forgot"){setMode(next);setError("");setMessage("");setPassword("");}
  return <AuthShell><h1 className="gym-title">{mode==="signin"?"Welcome back":mode==="forgot"?"Reset your password":"Choose a new password"}</h1><p className="gym-subtitle mb-8">{mode==="signin"?"Sign in to access your fitness workspace.":mode==="forgot"?"Enter your account email to receive a recovery link.":"Enter a new password for your account."}</p>
    {error && <div className="gym-error mb-4" role="alert">{error}</div>}{message && <div className="gym-card gym-auth-status mb-4" role="status">{message}</div>}
    <form key={mode} onSubmit={submit} className="gym-auth-form space-y-5">
      {mode!=="reset" && <label className="gym-field">Email address<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>}
      {mode!=="forgot" && <div className="gym-field"><label htmlFor="auth-password">Password</label><div className="relative"><input id="auth-password" required type={show?"text":"password"} minLength={mode==="reset"?8:undefined} autoComplete={mode==="reset"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Your password" className="!pr-20"/><button type="button" className="gym-password-toggle gym-auth-link" onClick={()=>setShow(!show)}>{show?"Hide":"Show"}</button></div></div>}
      {mode==="signin" && <button type="button" onClick={()=>changeMode("forgot")} className="text-sm gym-auth-link">Forgot password?</button>}
      <button className="gym-primary w-full !min-h-12" aria-busy={loading} disabled={loading}>{loading?"Please wait…":mode==="signin"?"Sign in":mode==="forgot"?"Send recovery link":"Update password"}</button>
    </form>
    {mode==="signin"?<p className="mt-7 text-center text-sm gym-auth-muted">New to Repmark? <Link href="/register" className="gym-auth-link font-semibold">Create an account</Link></p>:<button type="button" onClick={()=>changeMode("signin")} className="mt-7 text-sm gym-auth-link">Back to sign in</button>}
  </AuthShell>;
}

