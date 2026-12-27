"use client";

import { useEffect, useState } from "react";
import { themePreferenceKey } from "@/lib/theme-preference";

type Theme = "light" | "dark";

export default function ThemeToggle() {
  const [theme,setTheme] = useState<Theme>("dark");
  const [interacted,setInteracted] = useState(false);

  useEffect(()=>{
    const media=window.matchMedia("(prefers-color-scheme: dark)");
    const update=()=>setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    const systemChanged=()=>{
      try { if (localStorage.getItem(themePreferenceKey)) return; } catch { /* Use system theme. */ }
      document.documentElement.dataset.theme=media.matches ? "dark" : "light";
      update();
    };
    update();
    media.addEventListener("change",systemChanged);
    return ()=>media.removeEventListener("change",systemChanged);
  },[]);

  return <button type="button" role="switch" aria-label="Dark mode" aria-checked={theme==="dark"} title="Switch light or dark mode" className="gym-theme-toggle" data-interacted={interacted}
    onClick={()=>{
      const next=theme==="dark" ? "light" : "dark";
      document.documentElement.dataset.theme=next;
      setTheme(next);
      setInteracted(true);
      try { localStorage.setItem(themePreferenceKey,next); } catch { /* Apply for this visit. */ }
    }}><span className="gym-theme-track"><span key={theme} className="gym-theme-knob" aria-hidden="true">{theme==="dark" ? "☾" : "☀"}</span></span></button>;
}
