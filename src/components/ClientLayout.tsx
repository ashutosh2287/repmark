"use client";

import Link from "next/link";
import RepmarkBrand from "@/components/RepmarkBrand";
import { usePathname } from "next/navigation";
import { useSessionContext } from "@supabase/auth-helpers-react";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { setNavigationHint } from "@/lib/client-session";
import { supabase } from "@/lib/supabase";
import { LoadingDots } from "@/components/MotionEffects";
import { clearAccountDeviceData } from "@/lib/device-data";
import { workoutStorage, type WorkoutLogState } from "@/lib/workout-storage";
import ProfileCard, { AvatarPhoto } from "@/components/ProfileCard";
import { useAccountProfile } from "@/components/AccountProfile";
import ThemeToggle from "@/components/ThemeToggle";
import AttendanceProvider from "@/components/AttendanceProvider";

const navigation = [
  { href: "/dashboard", label: "Dashboard", symbol: "▦" },
  { href: "/workouts", label: "Workout Log", symbol: "▤" },
  { href: "/form-coach", label: "AI Form Trainer", symbol: "⌖" },
  { href: "/nutrition", label: "Nutrition", symbol: "◒" },
  { href: "/coach", label: "AI Coach", symbol: "✦" },
  { href: "/activity", label: "Activity", symbol: "↗" },
];

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, isLoading, error: authError } = useSessionContext();
  const connectionError = !!authError && (/fetch|network|temporarily unavailable|connection/i.test(authError.message) || authError.name === "AuthRetryableFetchError");
  const clearingDevice=useRef(false);
  const [collapsed, setCollapsed] = useState(false);
  const { profile, photo, open:profileOpen, setOpen:setProfileOpen } = useAccountProfile();
  const reducedMotion = useReducedMotion();
  const isPublic = pathname === "/signin" || pathname === "/register" || pathname === "/privacy";
  const user = session?.user;
  const name = profile?.full_name || user?.user_metadata?.full_name || user?.email || "Athlete";

  useEffect(() => {
    if (!isPublic && !isLoading && !session && !connectionError && !clearingDevice.current) {
      window.location.replace("/signin");
    }
  }, [isPublic, isLoading, session, connectionError]);

  useEffect(()=>{
    const root=document.documentElement;
    const viewport=window.visualViewport;
    const height=()=>viewport?.height??window.innerHeight;
    let baseline=height(),width=window.innerWidth;
    function update(){
      if(width!==window.innerWidth){width=window.innerWidth;baseline=height();}
      const editing=document.activeElement?.matches('input:not([type="checkbox"]):not([type="radio"]),textarea');
      if(!editing)baseline=height();
      root.toggleAttribute("data-repmark-keyboard",!!editing && baseline-height()>120);
    }
    window.addEventListener("resize",update);
    viewport?.addEventListener("resize",update);
    document.addEventListener("focusin",update);
    document.addEventListener("focusout",update);
    return ()=>{
      window.removeEventListener("resize",update);
      viewport?.removeEventListener("resize",update);
      document.removeEventListener("focusin",update);
      document.removeEventListener("focusout",update);
      root.removeAttribute("data-repmark-keyboard");
    };
  },[]);

  async function logout() {
    if (user) {
      try {
        const stored = await workoutStorage<WorkoutLogState | undefined>(user.id,"get");
        if ((stored?.draft || stored?.recoveries?.length || stored?.entries.some(row=>row.pending)) &&
            !window.confirm("There are unfinished or unsynced workouts on this device. Discard them and sign out?")) return;
      } catch { /* Browser storage may be disabled. The account session can still be closed. */ }
    }
    const {error} = await supabase.auth.signOut();
    if (error) throw error;
    if (user) await workoutStorage(user.id,"delete").catch(()=>undefined);
    setNavigationHint(false);
    window.location.replace("/signin");
  }

  async function clearDevice() {
    if(!user || !window.confirm("Clear Repmark data for this account on this device and sign out? This removes local drafts, unsynced workouts, Coach chats, favorites and calibration. Synced cloud records stay in your account."))return;
    clearingDevice.current=true;
    try {
      const {error}=await supabase.auth.signOut({scope:"local"});
      if(error)throw error;
    }catch(error){clearingDevice.current=false;throw error;}
    try {await clearAccountDeviceData(user.id);}
    catch {window.alert("Could not finish clearing local data. Use your browser’s site settings to clear Repmark data on this device.");}
    setNavigationHint(false);
    window.location.replace("/signin");
  }

  async function finishAccountDeletion() {
    if (!user) return;
    clearingDevice.current=true;
    try { await clearAccountDeviceData(user.id); }
    catch { window.alert("Account deleted. Clear Repmark site data in your browser to remove any remaining device records."); }
    try { await supabase.auth.signOut({scope:"local"}); }
    finally {
      setNavigationHint(false);
      window.location.replace("/signin");
    }
  }

  if (isPublic) return <main key={pathname} className="gym-app min-h-screen gym-page-enter">{children}</main>;

  return <AttendanceProvider key={user?.id ?? "signed-out"} userId={user?.id}>
    <div className="gym-app min-h-screen">
      <a className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-2 focus:left-2 gym-secondary" href="#workspace-main">Skip to main content</a>
      <aside className={`gym-sidebar ${collapsed ? "gym-sidebar-collapsed" : ""}`}>
        <Link href="/dashboard" className="gym-brand" aria-label="Repmark dashboard"><RepmarkBrand mark className="gym-mark gym-brand-compact w-9"/><span className="gym-sidebar-label gym-brand-expanded"><RepmarkBrand className="w-44"/></span></Link>
        <button className="gym-collapse" type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}><span aria-hidden="true" className="gym-collapse-chevron">‹</span></button>
        <LayoutGroup id="gym-desktop-navigation"><nav aria-label="Main navigation">
          {navigation.map(item => <Link key={item.href} href={item.href} title={item.label} aria-label={item.label} aria-current={pathname === item.href ? "page" : undefined} className={`gym-nav-link ${pathname === item.href ? "active" : ""}`}>
            {pathname === item.href && <motion.span layoutId="active-navigation" className="gym-nav-highlight" aria-hidden="true" initial={false} transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 32 }} />}
            <span aria-hidden="true" className="gym-nav-icon">{item.symbol}</span><span className="gym-sidebar-label">{item.label}</span>
          </Link>)}
        </nav></LayoutGroup>
      </aside>
      <div className={`gym-main ${collapsed ? "gym-main-wide" : ""}`}>
        <header className="gym-topbar"><RepmarkBrand className="w-32 md:hidden"/><span className="hidden md:block text-zinc-400 text-sm">{navigation.find(item => item.href === pathname)?.label || "Your workspace"}</span><div className="flex items-center gap-2 sm:gap-3"><span className="text-sm text-zinc-300 hidden md:block max-w-40 truncate">{name}</span><ThemeToggle/><button className="gym-avatar gym-avatar-button" type="button" aria-label="Open my profile" aria-haspopup="dialog" aria-expanded={profileOpen} title="My profile" disabled={!session} onClick={() => setProfileOpen(true)}>{photo ? <AvatarPhoto src={photo}/> : name.slice(0, 1).toUpperCase()}</button></div></header>
        <main id="workspace-main" tabIndex={-1} className="gym-content"><div key={pathname} className="gym-page-enter">{isLoading ? <div className="gym-card text-zinc-400 flex items-center gap-3"><LoadingDots/>Loading your workspace…</div> : session ? children : connectionError ? <div className="gym-card space-y-3" role="alert"><h2>Connection interrupted</h2><p className="text-zinc-400">Your session could not be refreshed. Check your internet connection and retry.</p><button className="gym-primary" onClick={()=>window.location.reload()}>Retry connection</button><Link href="/signin" className="gym-secondary inline-block">Sign in again</Link></div> : <div className="gym-card">Please sign in to continue.</div>}</div></main>
      </div>
      <nav className="gym-mobile-nav" aria-label="Mobile navigation">{navigation.map(item => <Link key={item.href} href={item.href} aria-label={item.label} aria-current={pathname===item.href ? "page" : undefined} className={pathname === item.href ? "active" : ""}><span aria-hidden="true">{item.symbol}</span><span>{item.href==="/workouts" ? "Workouts" : item.href==="/form-coach" ? "Form" : item.href==="/coach" ? "Coach" : item.label}</span></Link>)}</nav>
      <AnimatePresence>{profileOpen && session && <ProfileCard key={session.user.id} onClose={() => setProfileOpen(false)} onSignOut={logout} onClearDevice={clearDevice} onDeleted={finishAccountDeletion}/>}</AnimatePresence>
    </div>
  </AttendanceProvider>;
}
