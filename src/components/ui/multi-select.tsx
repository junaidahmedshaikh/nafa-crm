"use client";

import { useEffect, useId, useRef, useState } from "react";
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
      {open && (
        <ul id={listId} role="listbox" aria-multiselectable="true" className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-surface py-1 shadow-lg">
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
