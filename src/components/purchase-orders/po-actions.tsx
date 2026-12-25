"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CopyPlus, Download, FileCheck2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { EmailActions } from "@/components/documents/email-dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/modal";
import { deletePurchaseOrder, duplicatePurchaseOrder, setPoStatus } from "@/lib/actions/purchase-orders";
import type { DocumentEmailLog } from "@/lib/documents/repo";
import { PO_STATUSES, PO_STATUS_LABELS, isClosed, type PoStatus } from "@/lib/purchase-orders/schemas";

const linkBtn = "inline-flex h-9 pointer-coarse:h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-border-strong bg-surface px-3.5 text-xs font-semibold text-foreground hover:bg-surface-muted shadow-xs transition-colors cursor-pointer";

export function PoActions({ id, number, status, emails, canApprove }: { id: string; number: string; status: PoStatus; emails: DocumentEmailLog[]; canApprove: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dlg, setDlg] = useState<null | "cancel" | "delete">(null);
  const closed = isClosed(status);
  const unapproved = status === "draft" || status === "pending_approval";
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, after?: () => void) =>
    start(async () => { const r = await fn(); if (r.ok) { toast.success(ok); after?.(); router.refresh(); } else toast.error(r.error ?? "Something went wrong"); });
  const change = (s: string) => (s === "cancelled" ? setDlg("cancel") : run(() => setPoStatus(id, s), `Status: ${PO_STATUS_LABELS[s as PoStatus]}`));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {!closed && <Link href={`/purchase-orders/${id}/edit`} className={linkBtn}><Pencil className="h-4 w-4" aria-hidden />Edit</Link>}
        <a className={linkBtn} href={`/api/documents/purchase_order/${id}/pdf?download=1`}><Download className="h-4 w-4" aria-hidden />Download PDF</a>
        <a className={linkBtn} href={`/api/documents/purchase_order/${id}/pdf`} target="_blank" rel="noopener noreferrer"><FileCheck2 className="h-4 w-4" aria-hidden />Open / print</a>
        <EmailActions type="purchase_order" id={id} number={number} canSend={!unapproved && status !== "cancelled"} emails={emails} />
        <Button onClick={() => run(async () => { const r = await duplicatePurchaseOrder(id); if (r.ok) router.push(`/purchase-orders/${r.data.id}/edit`); return r; }, "Duplicate draft created")} disabled={pending}><CopyPlus className="h-4 w-4" aria-hidden />Duplicate</Button>
        {status === "draft" && <Button variant="danger-outline" onClick={() => setDlg("delete")}><Trash2 className="h-4 w-4" aria-hidden />Delete draft</Button>}
        {!closed && (
          <label className="ml-auto flex items-center gap-2 text-xs font-medium text-muted">Status
            <Select aria-label="Change status" value={status} disabled={pending} onChange={(e) => change(e.target.value)} className="w-44">
              {PO_STATUSES.map((s) => <option key={s} value={s} disabled={!canApprove && unapproved && !["draft", "pending_approval", "cancelled"].includes(s)}>{PO_STATUS_LABELS[s]}</option>)}
            </Select>
          </label>
        )}
      </div>
      <ConfirmDialog open={dlg === "cancel"} onClose={() => setDlg(null)} pending={pending} confirmLabel="Cancel purchase order" title={`Cancel ${number}?`}
        description="A cancelled order is kept for the record but can no longer be edited, emailed or change status."
        onConfirm={() => run(() => setPoStatus(id, "cancelled"), "Purchase order cancelled", () => setDlg(null))} />
      <ConfirmDialog open={dlg === "delete"} onClose={() => setDlg(null)} pending={pending} confirmLabel="Delete draft" title="Delete this draft?" description="This cannot be undone."
        onConfirm={() => run(async () => { const r = await deletePurchaseOrder(id); if (r.ok) router.replace("/purchase-orders"); return r; }, "Draft deleted", () => setDlg(null))} />
    </>
  );
}
