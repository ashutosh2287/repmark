"use client";

import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

export function AnimatedNumber({ value }: { value: number }) {
  const reducedMotion = useReducedMotion();
  const current = useRef(0);
  const [displayed, setDisplayed] = useState(0);

  useEffect(() => {
    if (reducedMotion || current.current === value) {
      current.current = value;
      setDisplayed(value);
      return;
    }
    const animation = animate(current.current, value, {
      duration: 0.65,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: latest => {
        current.current = latest;
        setDisplayed(Math.round(latest));
      },
    });
    return () => animation.stop();
  }, [value, reducedMotion]);

  return <span aria-label={String(value)} className="gym-animated-number">{reducedMotion ? value : displayed}</span>;
}

export function LoadingDots({ label = "Loading" }: { label?: string }) {
  return <span className="gym-loading-dots" role="status" aria-label={label}>
    <span/><span/><span/>
  </span>;
}
