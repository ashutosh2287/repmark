// src/components/HomeClientRevamp.tsx
"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";

// dynamic import to avoid loading TF on server
const PoseCanvas = dynamic(() => import("./PoseCanvas"), {
  ssr: false,
  loading: () => <div className="h-56 rounded-md bg-black/20 flex items-center justify-center">Loading camera…</div>,
});

type User = { name: string } | null;

export default function HomeClientRevamp() {
  const [user, setUser] = useState<User>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    // try to read cookie first (middleware-compatible) then localStorage
    try {
      const cookie = document.cookie.split(";").map(s => s.trim()).find(s => s.startsWith("aigym_user="));
      if (cookie) {
        const raw = decodeURIComponent(cookie.split("=")[1] || "");
        setUser(JSON.parse(raw));
        setShowLogin(false);
        return;
      }
    } catch (e) {
      // ignore
    }
    const saved = typeof window !== "undefined" ? localStorage.getItem("aigym_user") : null;
    if (saved) setUser(JSON.parse(saved));
    else setShowLogin(true);
  }, []);

  function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = (e.currentTarget.elements.namedItem("name") as HTMLInputElement | null)?.value || "Guest";
    const userObj = { name };
    setUser(userObj);
    setShowLogin(false);
    // set both localStorage and cookie for middleware compatibility (demo only)
    try {
      localStorage.setItem("aigym_user", JSON.stringify(userObj));
      const expires = new Date(Date.now() + 7 * 864e5).toUTCString();
      document.cookie = `aigym_user=${encodeURIComponent(JSON.stringify(userObj))}; path=/; expires=${expires}`;
    } catch (err) {
      console.warn("Could not persist user", err);
    }
  }

  function handleLogout() {
    setUser(null);
    try {
      localStorage.removeItem("aigym_user");
      document.cookie = `aigym_user=; path=/; max-age=0`;
    } catch (e) {}
    setShowLogin(true);
  }

  return (
    <div className="min-h-screen relative font-sans text-slate-100">
      {/* background */}
      <div className="fixed inset-0 -z-20">
        <Image src="/gym-bg.jpg" alt="Gym background" fill style={{ objectFit: "cover" }} priority />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/50 to-black/80" />
      </div>

      {/* header */}
      <header className="fixed top-0 left-0 right-0 z-40 backdrop-blur-sm bg-black/30 border-b border-white/5">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="text-lg md:text-2xl font-bold tracking-wide">Repmark</div>
            <nav className="hidden md:flex items-center gap-5 text-sm opacity-90">
              <a href="#dashboard" className="hover:underline">Dashboard</a>
              <a href="#form" className="hover:underline">Form</a>
              <a href="#nutrition" className="hover:underline">Nutrition</a>
              <a href="#coach" className="hover:underline">Coach</a>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {!user ? (
              <motion.button whileTap={{ scale: 0.98 }} onClick={() => setShowLogin(true)} className="px-4 py-2 rounded-full bg-white text-black text-sm font-medium shadow-md">
                Login
              </motion.button>
            ) : (
              <div className="flex items-center gap-3">
                <div className="text-sm">Hi, <span className="font-semibold">{user.name}</span></div>
                <motion.button whileTap={{ scale: 0.98 }} onClick={handleLogout} className="px-3 py-1 rounded-md bg-red-600/90 text-white text-sm">Logout</motion.button>
              </div>
            )}

            <button aria-label="menu" onClick={() => setMobileMenuOpen((v) => !v)} className="md:hidden p-2 rounded-md bg-white/10">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
            </button>
          </div>
        </div>

        {/* mobile menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="md:hidden overflow-hidden px-6 pb-4">
              <div className="flex flex-col gap-2 text-sm">
                <a href="#dashboard" onClick={() => setMobileMenuOpen(false)}>Dashboard</a>
                <a href="#form" onClick={() => setMobileMenuOpen(false)}>Form</a>
                <a href="#nutrition" onClick={() => setMobileMenuOpen(false)}>Nutrition</a>
                <a href="#coach" onClick={() => setMobileMenuOpen(false)}>Coach</a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="pt-28 max-w-6xl mx-auto px-6 pb-28">
        {/* hero */}
        <section className="grid md:grid-cols-2 gap-8 items-center py-12">
          <motion.div initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.6 }} className="space-y-6">
            <h1 className="text-4xl md:text-6xl font-extrabold leading-tight">Repmark Coach — Smarter training, beautifully presented</h1>
            <p className="max-w-xl text-sm opacity-80">Workout plans, on-device form feedback, and nutrition planning — with polished UI and a persistent background to set the mood.</p>

            <div className="flex gap-3">
              <a href="#dashboard" className="inline-block px-6 py-3 rounded-full bg-white text-black font-semibold shadow hover:scale-105 transform transition">Get Started</a>
              <a href="#coach" className="inline-block px-6 py-3 rounded-full border border-white/20 text-white/90 hover:bg-white/5 transition">Try Coach</a>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-6">
              <StatCard title="Plans" value="12" />
              <StatCard title="Avg Session" value="45 min" />
            </div>
          </motion.div>

          <motion.div initial={{ scale: 0.98, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.6 }} className="rounded-2xl bg-white/6 p-6 backdrop-blur-sm border border-white/5">
            <h3 className="text-lg font-semibold mb-3">Quick actions</h3>
            <div className="flex flex-col gap-3">
              <ActionButton label="Generate Plan" hint="Tailored 4-week program" />
              <ActionButton label="Analyze Form" hint="Upload squat/deadlift video" />
              <ActionButton label="Nutrition Planner" hint="Macro & calorie targets" />
            </div>
          </motion.div>
        </section>

        {/* dashboard */}
        <section id="dashboard" className="mt-12">
          <h2 className="text-2xl font-bold mb-6">Your Dashboard</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <DashboardCard title="My Plans" description="3 active plans" />
            <DashboardCard title="Form Feedback" description="2 recent uploads" />
            <DashboardCard title="Nutrition" description="Saved meal plans" />
          </div>
        </section>

        {/* coach form */}
        <section id="coach" className="mt-14">
          <h2 className="text-2xl font-bold mb-4">AI Form Trainer</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl p-4 bg-white/5 border border-white/5">
              <p className="text-sm opacity-85">On-device pose detection. No video leaves your browser.</p>
              <div className="mt-4 h-56 rounded-md bg-black/20 flex items-center justify-center overflow-hidden">
                <PoseCanvas />
              </div>
            </div>

            <div className="rounded-xl p-4 bg-white/5 border border-white/5">
              <h4 className="font-semibold">Recent feedback</h4>
              <ul className="mt-3 text-sm space-y-2 opacity-90">
                <li>Squat: Brace core, chest up, maintain neutral spine.</li>
                <li>Deadlift: Hips back, bar close to legs.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* nutrition */}
        <section id="nutrition" className="mt-14">
          <h2 className="text-2xl font-bold mb-4">Nutrition Planner</h2>
          <div className="rounded-xl p-6 bg-white/5 border border-white/5">
            <p className="text-sm opacity-85">Calculate calories and macros quickly — save, export PDF, or load previous plans.</p>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              <input className="p-3 rounded-md bg-black/20" placeholder="Age" />
              <input className="p-3 rounded-md bg-black/20" placeholder="Height (cm)" />
              <input className="p-3 rounded-md bg-black/20" placeholder="Weight (kg)" />
            </div>
          </div>
        </section>
      </main>

      {/* login modal */}
      <AnimatePresence>
        {showLogin && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60" />
            <motion.form onSubmit={handleLogin} initial={{ scale: 0.95, y: 20, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} transition={{ duration: 0.18 }} className="relative w-full max-w-md bg-white/6 border border-white/10 backdrop-blur-md rounded-2xl p-6 z-10">
              <h3 className="text-lg font-semibold mb-2">Welcome to Repmark</h3>
              <p className="text-sm opacity-80 mb-4">Login to save plans, upload form videos, and access your Coach.</p>

              <label className="block text-xs opacity-80 mb-1">Display name</label>
              <input name="name" className="w-full p-3 rounded-md bg-black/10 mb-3" placeholder="Enter your name" />

              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowLogin(false)} className="px-4 py-2 rounded-md border border-white/10">Continue as guest</button>
                <button className="px-4 py-2 rounded-md bg-white text-black font-semibold">Login</button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* helper components */
function StatCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-xl p-4 bg-white/5 border border-white/5 flex flex-col gap-2">
      <div className="text-xs text-white/80">{title}</div>
      <div className="text-2xl font-bold">{value}</div>
    </div>
  );
}

function ActionButton({ label, hint }: { label: string; hint?: string }) {
  return (
    <motion.button whileHover={{ y: -4 }} whileTap={{ scale: 0.98 }} className="w-full text-left p-3 rounded-lg bg-black/20 border border-white/5">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-semibold">{label}</div>
          <div className="text-xs opacity-80">{hint}</div>
        </div>
        <div className="text-sm opacity-70">➜</div>
      </div>
    </motion.button>
  );
}

function DashboardCard({ title, description }: { title: string; description?: string }) {
  return (
    <motion.div whileHover={{ y: -6 }} className="rounded-xl p-6 bg-white/5 border border-white/5">
      <div className="text-sm font-semibold">{title}</div>
      <div className="mt-2 text-xs opacity-80">{description}</div>
    </motion.div>
  );
}

