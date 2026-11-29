"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Power, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { Card, CardHeader } from "@/components/ui/layout";
import { saveAdminNotes, setPersonActive, setVerification } from "@/lib/actions/manpower";
import { VERIFICATION_LABELS, type Verification } from "@/lib/manpower/calc";

const TONE = { pending: "warning", approved: "success", rejected: "danger" } as const;

/** Verification status, active/inactive and internal admin notes. Only shown to managers; the database refuses anyone else too. */
export function ProfileAdmin({ id, status, active, notes, registered }: { id: string; status: Verification; active: boolean; notes: string; registered: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState(notes);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => { const r = await fn(); if (r.ok) { toast.success(ok); router.refresh(); } else toast.error(r.error ?? "Something went wrong"); });

  return (
    <Card>
      <CardHeader title="Verification & admin" action={<span className="flex items-center gap-2"><Badge tone={TONE[status]}>{VERIFICATION_LABELS[status]}</Badge><Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Inactive"}</Badge></span>} />
      <div className="space-y-4 p-5">
        {registered && <p className="text-xs text-muted">Self-registered on {registered}.</p>}
        <div className="flex flex-wrap gap-2">
          {status !== "approved" && <Button variant="primary" loading={pending} onClick={() => run(() => setVerification(id, "approved"), "Profile approved")}><Check className="h-4 w-4" aria-hidden />Approve</Button>}
          {status !== "rejected" && <Button variant="danger-outline" loading={pending} onClick={() => run(() => setVerification(id, "rejected"), "Profile rejected")}><X className="h-4 w-4" aria-hidden />Reject</Button>}
          {status !== "pending" && <Button loading={pending} onClick={() => run(() => setVerification(id, "pending"), "Moved back to pending")}><RotateCcw className="h-4 w-4" aria-hidden />Back to pending</Button>}
          <Button loading={pending} onClick={() => run(() => setPersonActive(id, !active), active ? "Marked inactive" : "Marked active")}><Power className="h-4 w-4" aria-hidden />{active ? "Mark inactive" : "Mark active"}</Button>
        </div>
        <p className="text-xs text-muted">Only approved, active people can be assigned to projects.</p>
        <div className="space-y-1.5">
          <label htmlFor="admin-notes" className="text-[13px] font-medium">Admin notes <span className="font-normal text-muted">(internal — never shown on client PDFs)</span></label>
          <Textarea id="admin-notes" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={3000} />
          <div className="flex justify-end"><Button size="sm" loading={pending} disabled={text.trim() === notes.trim()} onClick={() => run(() => saveAdminNotes(id, text), "Notes saved")}>Save notes</Button></div>
        </div>
      </div>
    </Card>
  );
}

/** Approve / reject straight from the list for people waiting for verification. */
export function QuickVerify({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (s: "approved" | "rejected", ok: string) =>
    start(async () => { const r = await setVerification(id, s); if (r.ok) { toast.success(ok); router.refresh(); } else toast.error(r.error); });
  return (
    <span className="inline-flex gap-1">
      <Button size="icon" variant="ghost" disabled={pending} aria-label={`Approve ${name}`} title="Approve" onClick={() => run("approved", `${name} approved`)}><Check className="h-4 w-4 text-success" /></Button>
      <Button size="icon" variant="ghost" disabled={pending} aria-label={`Reject ${name}`} title="Reject" onClick={() => run("rejected", `${name} rejected`)}><X className="h-4 w-4 text-danger" /></Button>
    </span>
  );
}
