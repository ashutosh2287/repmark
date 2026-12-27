"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase"; // updated to relative path

export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = useState<string | null | "loading">("loading");

  useEffect(() => {
    // Get the current user once
    supabase.auth.getUser().then(({ data }) => {
      setEmail(data.user?.email ?? null);
    });

    // Subscribe to auth state changes
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setEmail(session?.user?.email ?? null);
    });

    // Cleanup subscription on unmount
    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  if (email === "loading") {
    return <div className="mt-16 text-center text-white/70">Loading…</div>;
  }

  if (!email) {
    return (
      <div className="max-w-md mx-auto mt-16 space-y-3 text-center">
        <p className="text-white/80">You need to sign in to access this page.</p>
        <Link
          href="/signin"
          className="inline-block bg-white text-black rounded px-3 py-2"
        >
          Go to Sign in
        </Link>
      </div>
    );
  }

  // If logged in → render the protected content
  return <>{children}</>;
}
