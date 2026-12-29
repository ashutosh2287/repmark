"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

export default function TrainingSheet({title,onClose,children,actions}:{title:string;onClose:()=>void;children:ReactNode;actions?:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  function dismiss() {
    const dialog=ref.current;
    if (!dialog || dialog.dataset.closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return onClose();
    dialog.dataset.closing="true";
    const animation=dialog.animate([{opacity:1,translate:"0 0"},{opacity:0,translate:"0 1rem"}],{duration:140,fill:"forwards"});
    animation.finished.then(onClose,()=>{});
  }
  return <dialog ref={ref} aria-labelledby={titleId} className="training-sheet" onCancel={e=>{e.preventDefault();dismiss();}}
    onClick={e=>{if(e.target===ref.current){const r=ref.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();}}}>
    <header><h2 id={titleId}>{title}</h2><button type="button" className="gym-secondary" onClick={dismiss} aria-label="Close panel">×</button></header>
    {children}
    {actions && <footer>{actions}<button type="button" className="gym-secondary" onClick={dismiss}>Back to workout</button></footer>}
  </dialog>;
}
