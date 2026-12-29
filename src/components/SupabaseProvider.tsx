// src/components/SupabaseProvider.tsx
"use client";

import React, { useEffect } from "react";
import { clearLegacyAuthCopies, setNavigationHint } from "@/lib/client-session";
import { supabase } from "@/lib/supabase";
import { SessionContextProvider } from "@supabase/auth-helpers-react";

export default function SupabaseProvider({ children }: { children: React.ReactNode }) {

  useEffect(()=>{
    clearLegacyAuthCopies();
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT")setNavigationHint(false);
      else if(session)setNavigationHint(true);
    });
    return ()=>data.subscription.unsubscribe();
  },[]);
  return <SessionContextProvider supabaseClient={supabase}>{children}</SessionContextProvider>;
}

