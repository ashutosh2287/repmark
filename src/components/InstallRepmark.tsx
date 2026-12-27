"use client";

import { useEffect, useState } from "react";

interface BrowserInstallEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function InstallRepmark() {
  const [installed,setInstalled] = useState(false);
  const [prompt,setPrompt] = useState<BrowserInstallEvent | null>(null);

  useEffect(()=>{
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const update = () => setInstalled(displayMode.matches ||
      (navigator as Navigator & {standalone?: boolean}).standalone === true);
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as BrowserInstallEvent);
    };
    const finish = () => {setInstalled(true);setPrompt(null);};
    update();
    displayMode.addEventListener("change",update);
    window.addEventListener("beforeinstallprompt",capture);
    window.addEventListener("appinstalled",finish);
    return ()=>{
      displayMode.removeEventListener("change",update);
      window.removeEventListener("beforeinstallprompt",capture);
      window.removeEventListener("appinstalled",finish);
    };
  },[]);

  if (installed || process.env.NODE_ENV !== "production") return null;
  if (prompt) return <button type="button" className="gym-secondary" onClick={async()=>{
    setPrompt(null);
    try {
      const {outcome}=await prompt.prompt();
      if (outcome === "accepted") setInstalled(true);
    } catch { /* The browser menu remains available. */ }
  }}>Install Repmark</button>;

  return <details className="mt-3 text-sm text-zinc-300">
    <summary className="cursor-pointer text-orange-300">Install Repmark</summary>
    <p className="mt-2">iPhone Safari · Share → Add to Home Screen → Open as Web App.</p>
    <p className="mt-1">Android Chrome · Menu → Install app or Add to Home screen.</p>
  </details>;
}
