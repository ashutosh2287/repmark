"use client";

import { useEffect, useRef, useState } from "react";

const holdMs = 900;

export default function HoldVisit({ recorded, today, onMark }: {
  recorded: boolean; today: boolean; onMark: () => void;
}) {
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  function cancel() {
    clearTimeout(timeout.current);
    timeout.current = undefined;
    setHolding(false);
  }
  useEffect(() => {
    const stop = () => { if (document.hidden) cancel(); };
    document.addEventListener("visibilitychange", stop);
    return () => {
      clearTimeout(timeout.current);
      document.removeEventListener("visibilitychange", stop);
    };
  }, []);
  const label = today ? "Mark today’s visit" : "Mark gym visit";
  if (recorded) return <span className="gym-visit-recorded">Visit recorded</span>;
  return <div className="flex flex-wrap gap-2 items-center">
    <button type="button" className="gym-primary gym-hold-visit" data-holding={holding}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setHolding(true);
        timeout.current = setTimeout(() => { cancel(); if (!document.hidden) onMark(); }, holdMs);
      }}
      onPointerMove={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) cancel();
      }}
      onPointerUp={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel}
      onBlur={cancel} onContextMenu={event => event.preventDefault()}
      onClick={event => { if (event.detail === 0) setConfirming(true); }}>
      <span>{today ? "Hold to mark today’s visit and start workout" : "Hold to mark gym visit"}</span>
    </button>
    {!confirming ? <button type="button" className="gym-secondary" onClick={() => setConfirming(true)}
      aria-label={label + " with confirmation"}>Use confirmation</button>
      : <><button type="button" className="gym-primary" onClick={() => { setConfirming(false); onMark(); }}>Confirm gym visit</button>
        <button type="button" className="gym-secondary" onClick={() => setConfirming(false)}>Cancel</button></>}
  </div>;
}
