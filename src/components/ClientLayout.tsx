"use client";

import Link from "next/link";
import RepmarkBrand from "@/components/RepmarkBrand";
import { usePathname } from "next/navigation";
import { useSessionContext } from "@supabase/auth-helpers-react";
import { useEffect, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { supabase } from "@/lib/supabase";
import { LoadingDots } from "@/components/MotionEffects";
import { workoutStorage, type WorkoutLogState } from "@/lib/workout-storage";
import ProfileCard from "@/components/ProfileCard";
import ThemeToggle from "@/components/ThemeToggle";

const navigation = [
  { href: "/dashboard", label: "Dashboard", symbol: "▦" },
  { href: "/workouts", label: "Workout Log", symbol: "▤" },
  { href: "/form-coach", label: "AI Form Trainer", symbol: "⌖" },
  { href: "/nutrition", label: "Nutrition", symbol: "◒" },
  { href: "/coach", label: "AI Coach", symbol: "✦" },
];

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, isLoading, error: authError } = useSessionContext();
  const connectionError = !!authError && (/fetch|network|temporarily unavailable|connection/i.test(authError.message) || authError.name === "AuthRetryableFetchError");
  const [collapsed, setCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const isPublic = pathname === "/signin" || pathname === "/register";
  const user = session?.user;
  const name = user?.user_metadata?.full_name || user?.email || "Athlete";

  useEffect(() => {
    if (!isPublic && !isLoading && !session && !connectionError) {
      window.location.replace("/signin");
    }
  }, [isPublic, isLoading, session, connectionError]);

  async function logout() {
    if (user) {
      try {
        const stored = await workoutStorage<WorkoutLogState | undefined>(user.id,"get");
        if ((stored?.draft || stored?.entries.some(row=>row.pending)) &&
            !window.confirm("There are unfinished or unsynced workouts on this device. Discard them and sign out?")) return;
        await workoutStorage(user.id,"delete");
      } catch { /* Browser storage may be disabled. The account session can still be closed. */ }
    }
    await supabase.auth.signOut();
    document.cookie = "aigym_user=; path=/; max-age=0";
    localStorage.removeItem("aigym_user");
    localStorage.removeItem("aigym_token");
    window.location.replace("/signin");
  }

  if (isPublic) return <main key={pathname} className="gym-app min-h-screen gym-page-enter">{children}</main>;

  return (
    <div className="gym-app min-h-screen">
      <aside className={`gym-sidebar ${collapsed ? "gym-sidebar-collapsed" : ""}`}>
        <Link href="/dashboard" className="gym-brand" aria-label="Repmark dashboard"><RepmarkBrand mark className="gym-mark gym-brand-compact w-9"/><span className="gym-sidebar-label gym-brand-expanded"><RepmarkBrand className="w-44"/></span></Link>
        <button className="gym-collapse" type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}><span aria-hidden="true" className="gym-collapse-chevron">‹</span></button>
        <LayoutGroup id="gym-desktop-navigation"><nav aria-label="Main navigation">
          {navigation.map(item => <Link key={item.href} href={item.href} title={item.label} aria-label={item.label} aria-current={pathname === item.href ? "page" : undefined} className={`gym-nav-link ${pathname === item.href ? "active" : ""}`}>
            {pathname === item.href && <motion.span layoutId="active-navigation" className="gym-nav-highlight" aria-hidden="true" initial={false} transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 32 }} />}
            <span aria-hidden="true" className="gym-nav-icon">{item.symbol}</span><span className="gym-sidebar-label">{item.label}</span>
          </Link>)}
        </nav></LayoutGroup>
        <div className="gym-sidebar-footer">
          <div className="gym-sidebar-label gym-sidebar-name truncate text-sm text-zinc-400">{name}</div>
          <button className="gym-secondary gym-sidebar-signout w-full" aria-label="Sign out" title="Sign out" onClick={logout}><span aria-hidden="true">↪</span><span className="gym-sidebar-label">Sign out</span></button>
        </div>
      </aside>
      <div className={`gym-main ${collapsed ? "gym-main-wide" : ""}`}>
        <header className="gym-topbar"><RepmarkBrand className="w-28 md:hidden"/><span className="hidden md:block text-zinc-400 text-sm">{navigation.find(item => item.href === pathname)?.label || "Your workspace"}</span><div className="flex items-center gap-2 sm:gap-3"><span className="text-sm text-zinc-300 hidden sm:block">{name}</span><ThemeToggle/><button className="gym-avatar gym-avatar-button" type="button" aria-label="Open my profile" aria-haspopup="dialog" aria-expanded={profileOpen} title="My profile" disabled={!session} onClick={() => setProfileOpen(true)}>{name.slice(0, 1).toUpperCase()}</button><button className="gym-mobile-signout text-xs md:hidden text-zinc-300" onClick={logout}>Sign out</button></div></header>
        <main className="gym-content"><div key={pathname} className="gym-page-enter">{isLoading ? <div className="gym-card text-zinc-400 flex items-center gap-3"><LoadingDots/>Loading your workspace…</div> : session ? children : connectionError ? <div className="gym-card space-y-3" role="alert"><h2>Connection interrupted</h2><p className="text-zinc-400">Your session could not be refreshed. Check your internet connection and retry.</p><button className="gym-primary" onClick={()=>window.location.reload()}>Retry connection</button><Link href="/signin" className="gym-secondary inline-block">Sign in again</Link></div> : <div className="gym-card">Please sign in to continue.</div>}</div></main>
      </div>
      <nav className="gym-mobile-nav" aria-label="Mobile navigation">{navigation.map(item => <Link key={item.href} href={item.href} aria-label={item.label} aria-current={pathname===item.href ? "page" : undefined} className={pathname === item.href ? "active" : ""}><span aria-hidden="true">{item.symbol}</span><span>{item.href==="/workouts" ? "Workouts" : item.href==="/form-coach" ? "Form" : item.href==="/coach" ? "Coach" : item.label}</span></Link>)}</nav>
      <AnimatePresence>{profileOpen && session && <ProfileCard key="profile" onClose={() => setProfileOpen(false)} />}</AnimatePresence>
    </div>
  );
}
