"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Option = { value: string; label: ReactNode; disabled: boolean };
type OptionProps = { value?: string | number; children?: ReactNode; disabled?: boolean };
type Placement = { left: number; width: number; top?: number; bottom?: number; maxHeight: number; above: boolean; originX: number };

function optionText(label: ReactNode): string {
  return Children.toArray(label).map(child => typeof child === "string" || typeof child === "number" ? String(child) : "").join("");
}

function matchesSearch(label: ReactNode, query: string): boolean {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const compact = optionText(label).toLowerCase().replace(/[^a-z0-9]/g, "");
  return words.every(word => compact.includes(word.replace(/[^a-z0-9]/g, "").replace(/s$/, "")));
}

export default function AnimatedSelect({ value, onValueChange, children, disabled = false, className = "", editable = false, id, label, maxLength, searchRank, emptyMessage }: {
  value: string | number;
  onValueChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
  editable?: boolean;
  id?: string;
  label?: string;
  maxLength?: number;
  searchRank?: (value: string, query: string) => number;
  emptyMessage?: string;
}) {
  const listId = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState(false);
  const [active, setActive] = useState(-1);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const reducedMotion = useReducedMotion();
  const typeahead = useRef({ text: "", time: 0 });
  const options: Option[] = Children.toArray(children).flatMap(child => {
    if (!isValidElement<OptionProps>(child) || child.type !== "option") return [];
    return [{ value: String(child.props.value ?? optionText(child.props.children)), label: child.props.children, disabled: !!child.props.disabled }];
  });
  const selected = options.find(option => option.value === String(value));
  const visible = editable && filter
    ? searchRank
      ? options.map(option => ({ option, rank: searchRank(option.value, String(value)) }))
        .filter(({ rank }) => rank >= 0).sort((a, b) => b.rank - a.rank).map(({ option }) => option)
      : options.filter(option => matchesSearch(option.label, String(value)))
    : options;
  const expanded = open && !disabled;

  function close() {
    setOpen(false);
    setActive(-1);
    setFilter(false);
  }

  function show() {
    if (disabled) return;
    setFilter(false);
    setActive(options.findIndex(option => option.value === String(value) && !option.disabled));
    setOpen(true);
  }

  function choose(option: Option, fromPointer=false) {
    if (option.disabled) return;
    onValueChange(option.value);
    close();
    if(fromPointer && editable && window.matchMedia("(pointer: coarse)").matches){
      anchor.current?.querySelector("input")?.blur();
    }
  }

  useLayoutEffect(() => {
    if (!expanded) return;
    function position(event?: Event) {
      if (event?.type === "scroll" && event.target instanceof Node && list.current?.contains(event.target)) return;
      if (!anchor.current) return;
      const rect = anchor.current.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const left = viewport?.offsetLeft ?? 0;
      const right = left + (viewport?.width ?? window.innerWidth);
      const belowSpace = bottom - rect.bottom - 12;
      const aboveSpace = rect.top - top - 12;
      const above = belowSpace < 220 && aboveSpace > belowSpace;
      const width = Math.min(Math.max(rect.width, 180), right - left - 16);
      const menuLeft = Math.max(left + 8, Math.min(rect.left, right - width - 8));
      const originX = Math.max(0, Math.min(width, rect.left + rect.width / 2 - menuLeft));
      setPlacement({ left: menuLeft, width, originX,
        ...(above ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
        maxHeight: Math.max(40, Math.min(320, above ? aboveSpace : belowSpace)), above });
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: PointerEvent | FocusEvent) {
      const target = event.target as Node;
      if (!anchor.current?.contains(target) && !list.current?.contains(target)) close();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [expanded]);

  const positioned = placement !== null;
  useEffect(() => {
    if (expanded && active >= 0) list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, expanded, positioned]);

  useEffect(() => { if (disabled) close(); }, [disabled]);

  function keyboard(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && expanded) { event.preventDefault(); close(); return; }
    if (event.key === "Tab") { close(); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!expanded) show();
      const items = expanded ? visible : options;
      const direction = event.key === "ArrowDown" ? 1 : -1;
      let index = expanded ? active : items.findIndex(option => option.value === String(value));
      if (index < 0 && direction < 0) index = items.length;
      for (let step = 0; step < items.length; step++) {
        index = (index + direction + items.length) % items.length;
        if (!items[index].disabled) { setActive(index); break; }
      }
      return;
    }
    if (expanded && (event.key === "Enter" || (!editable && event.key === " "))) {
      event.preventDefault();
      const option = visible[active] ?? (editable && filter && value ? visible[0] : undefined);
      if (option) choose(option); else close();
      return;
    }
    if (!editable && (event.key === "Home" || event.key === "End")) {
      event.preventDefault();
      if (!expanded) show();
      setActive(event.key === "Home" ? options.findIndex(option => !option.disabled) : options.findLastIndex(option => !option.disabled));
      return;
    }
    if (!editable && event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const text = (now - typeahead.current.time < 700 ? typeahead.current.text : "") + event.key.toLowerCase();
      typeahead.current = { text, time: now };
      const index = options.findIndex(option => !option.disabled && optionText(option.label).toLowerCase().startsWith(text));
      if (index >= 0) { event.preventDefault(); if (!expanded) show(); setActive(index); }
    }
  }

  const chevron = <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="gym-select-chevron"><path d="m5 8 5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  const activeId = expanded && active >= 0 && visible[active] ? `${listId}-${active}` : undefined;

  return <span ref={anchor} className={`gym-select ${editable ? "gym-select-editable" : ""} ${className}`} data-open={expanded}>
    {editable ? <>
      <input id={id} aria-label={label} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined} aria-activedescendant={activeId} aria-haspopup="listbox" disabled={disabled} autoComplete="off" maxLength={maxLength}
        value={value} onFocus={() => { if (value) setFilter(true); setOpen(true); }} onChange={event => { onValueChange(event.target.value); setFilter(true); setActive(-1); setOpen(true); }} onKeyDown={keyboard}/>
      <button type="button" className="gym-select-arrow" aria-label={expanded ? "Close exercise suggestions" : "Browse exercise suggestions"} aria-expanded={expanded} aria-controls={expanded ? listId : undefined} disabled={disabled}
        onClick={() => expanded ? close() : show()} onKeyDown={keyboard}>{chevron}</button>
    </> : <button type="button" role="combobox" id={id} aria-label={label} aria-expanded={expanded} aria-controls={expanded ? listId : undefined} aria-activedescendant={activeId} aria-haspopup="listbox" className="gym-select-trigger" disabled={disabled} onClick={() => expanded ? close() : show()} onKeyDown={keyboard}>
      <span className="gym-select-value">{selected?.label ?? String(value)}</span>{chevron}
    </button>}
    {typeof document !== "undefined" && createPortal(<AnimatePresence>
      {expanded && placement && <motion.div ref={list} id={listId} role="listbox" aria-label={label ?? "Available options"} className="gym-select-menu" key="menu"
        style={{ left: placement.left, width: placement.width, top: placement.top, bottom: placement.bottom, maxHeight: placement.maxHeight, transformOrigin: `${placement.originX}px ${placement.above ? "100%" : "0%"}` }}
        initial={reducedMotion ? false : { opacity: 0, scale: .94, y: placement.above ? 4 : -4 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reducedMotion ? { opacity: 0, pointerEvents:"none" } : { opacity: 0, pointerEvents:"none", scale: .96, y: placement.above ? 3 : -3 }} transition={{ duration: reducedMotion ? 0 : .18, ease: [0.22, 1, 0.36, 1] }}>
        {visible.map((option, index) => <div key={option.value} id={`${listId}-${index}`} data-index={index} role="option" aria-selected={String(value) === option.value} aria-disabled={option.disabled || undefined}
          className="gym-select-option" data-active={active === index} onMouseDown={event => event.preventDefault()} onClick={event => { event.preventDefault(); event.stopPropagation(); choose(option,true); }}>
          <span>{option.label}</span>{String(value) === option.value && <span aria-hidden="true" className="gym-select-check">✓</span>}
        </div>)}
        {!visible.length && <p className="gym-select-empty" role="status">{emptyMessage ?? "No matching exercises. You can enter your own name."}</p>}
      </motion.div>}
    </AnimatePresence>, document.body)}
  </span>;
}
