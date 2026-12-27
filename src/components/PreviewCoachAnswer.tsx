"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function PreviewCoachAnswer({sample}: {sample: number}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function generate() {
    setPending(true);
    setMessage("");
    try {
      const {data} = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in to run the local Coach.");
      const res = await fetch("/api/model-preview/coach", {
        method:"POST", headers:{"Content-Type":"application/json", Authorization:`Bearer ${data.session.access_token}`},
        body:JSON.stringify({sample})
      });
      if (!res.ok) throw new Error(res.status === 401 ? "Sign in again to run this sample." : "Local Coach unavailable. Check Ollama and retry.");
      setMessage((await res.json()).answer);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not run this sample."); }
    finally { setPending(false); }
  }
  return <div><button className="gym-secondary" disabled={pending} onClick={generate}>
    {pending ? "Generating…" : "Generate local Coach answer"}</button>
    <p role="status" className="mt-2 whitespace-pre-wrap">{message}</p></div>;
}
