"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Accessible modal built on the native <dialog> element (focus trap, Esc to close, backdrop). */
export function Modal({
  open, onClose, title, description, children, className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
      className={cn("m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-[2px]", className)}
    >
      {open && (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">{title}</h2>
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close dialog">
              <X className="h-4 w-4" />
            </Button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Confirmation for destructive or hard-to-reverse actions. */
export function ConfirmDialog({
  open, onClose, onConfirm, title, description, confirmLabel, pending, destructive = true,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  pending?: boolean;
  destructive?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} description={description} className="max-w-md">
      <div className="mt-2 flex justify-end gap-2">
        <Button onClick={onClose} disabled={pending}>Cancel</Button>
        <Button variant={destructive ? "danger" : "primary"} onClick={onConfirm} loading={pending}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

/** In-app replacement for window.confirm: `if (await confirm({ ... }))`. Render `dialog` once in the component. */
export function useConfirm() {
  const [ask, setAsk] = useState<{ title: string; description: string; confirmLabel: string; destructive?: boolean; resolve: (ok: boolean) => void } | null>(null);
  const confirm = useCallback(
    (o: { title: string; description?: string; confirmLabel: string; destructive?: boolean }) =>
      new Promise<boolean>((resolve) => setAsk({ description: "", ...o, resolve })),
    [],
  );
  const answer = (ok: boolean) => { ask?.resolve(ok); setAsk(null); };
  const dialog = (
    <ConfirmDialog open={!!ask} onClose={() => answer(false)} onConfirm={() => answer(true)} title={ask?.title ?? ""} description={ask?.description ?? ""} confirmLabel={ask?.confirmLabel ?? ""} destructive={ask?.destructive ?? true} />
  );
  return { confirm, dialog };
}
