"use client";

import { useId, useState } from "react";

const heart = "M12 21S2.4 15.5 2.4 8.7a4.9 4.9 0 0 1 9.6-1.5 4.9 4.9 0 0 1 9.6 1.5C21.6 15.5 12 21 12 21Z";

export default function FavoriteButton({ name, pressed, onToggle }: { name: string; pressed: boolean; onToggle: () => void }) {
  const clip = useId();
  const [interacted, setInteracted] = useState(false);
  return <button type="button" className="gym-favorite gym-secondary" aria-label={`Favorite ${name}`} title={`Favorite ${name}`} aria-pressed={pressed}
    onClick={() => { setInteracted(true); onToggle(); }}>
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true">
      <defs><clipPath id={clip}><path d={heart}/></clipPath></defs>
      {pressed && <g clipPath={`url(#${clip})`}><path className={interacted ? "gym-heart-fill" : undefined} fill="currentColor" d="M0 2Q4 -1 8 2T16 2T24 2V25H0Z"/></g>}
      <path d={heart} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/>
    </svg>
  </button>;
}
