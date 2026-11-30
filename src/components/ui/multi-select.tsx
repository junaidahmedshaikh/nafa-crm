"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** A dropdown that allows several choices: shows what is picked, opens a checklist, closes on outside click or Escape. */
export function MultiSelect({
  options, value, onChange, placeholder = "Select…", invalid, id, ariaDescribedBy,
}: {
  options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; placeholder?: string; invalid?: boolean; id?: string; ariaDescribedBy?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  // The list is fixed-positioned from the button's rectangle so a scrolling parent (the modal) can neither clip it nor grow because of it.
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
      const flip = below < 200 && above > below;
      setPos({ left: r.left, width: r.width, ...(flip ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }), maxHeight: Math.max(140, Math.min(288, flip ? above : below)) });
    };
    place();
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open, value.length]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);

  const chosen = options.filter((o) => value.includes(o.value));
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : options.map((o) => o.value).filter((x) => x === v || value.includes(x)));

  return (
    <div ref={box} className="relative">
      <button
        type="button" id={id} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-describedby={ariaDescribedBy} onClick={() => setOpen((o) => !o)}
        className={cn("flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border bg-surface px-3 py-1.5 text-left text-sm", invalid ? "border-danger" : "border-border-strong")}
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1">
          {chosen.length ? chosen.map((o) => <span key={o.value} className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-xs">{o.label}</span>) : <span className="text-muted">{placeholder}</span>}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && pos && (
        <ul id={listId} role="listbox" aria-multiselectable="true" style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }} className="z-[60] overflow-y-auto overscroll-contain rounded-md border border-border bg-surface py-1 shadow-lg">
          {value.length > 0 && <li role="presentation" className="flex items-center justify-between border-b border-border px-3 pb-1.5 pt-1 text-xs text-muted"><span>{value.length} selected</span><button type="button" onClick={() => onChange([])} className="font-medium text-foreground hover:underline">Clear</button></li>}
          {options.map((o) => {
            const on = value.includes(o.value);
            return (
              <li key={o.value} role="option" aria-selected={on}>
                <button type="button" onClick={() => toggle(o.value)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-muted pointer-coarse:py-3">
                  <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-foreground bg-foreground text-background" : "border-border-strong")}>{on && <Check className="h-3 w-3" aria-hidden />}</span>
                  {o.label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
