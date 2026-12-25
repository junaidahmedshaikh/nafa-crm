"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Eye, Pencil } from "lucide-react";
import { EmailRowAction } from "@/components/documents/email-dialog";
import { LinkButton, buttonVariants } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { isClosed, type PoStatus } from "@/lib/purchase-orders/schemas";

type PoQuickProps = {
  id: string;
  poNumber: string;
  status: PoStatus | string;
  subtitle?: string;
};

/** Clicking a PO number opens quick choices to View, Edit (when editable), or Download PDF. */
export function PoNumberAction({ id, poNumber, status, subtitle }: PoQuickProps) {
  const [open, setOpen] = useState(false);
  const closed = isClosed(String(status));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="cursor-pointer text-left font-medium hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
      >
        {poNumber}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={poNumber}
        description={subtitle || "Choose whether to view, edit, or download this purchase order."}
        className="max-w-sm"
      >
        <div className="flex flex-col gap-2">
          <LinkButton href={`/purchase-orders/${id}`} variant="primary" onClick={() => setOpen(false)}>
            <Eye className="h-4 w-4" aria-hidden />
            View purchase order
          </LinkButton>
          {!closed && (
            <LinkButton href={`/purchase-orders/${id}/edit`} variant="secondary" onClick={() => setOpen(false)}>
              <Pencil className="h-4 w-4" aria-hidden />
              Edit purchase order
            </LinkButton>
          )}
          <a
            href={`/api/documents/purchase_order/${id}/pdf?download=1`}
            className={buttonVariants({ variant: "outline" })}
            onClick={() => setOpen(false)}
          >
            <Download className="h-4 w-4" aria-hidden />
            Download PDF
          </a>
          {closed && (
            <p className="pt-1 text-xs text-muted">
              Completed or cancelled purchase orders cannot be edited.
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}

/** Inline row action buttons (View, Edit, Download PDF, and optional Email). */
export function PoRowActions({
  id,
  poNumber,
  status,
  showEmail = false,
}: {
  id: string;
  poNumber: string;
  status: PoStatus | string;
  showEmail?: boolean;
}) {
  const closed = isClosed(String(status));
  return (
    <div className="inline-flex items-center justify-end gap-1">
      <Link
        href={`/purchase-orders/${id}`}
        className={buttonVariants({ variant: "ghost", size: "icon" })}
        aria-label={`View ${poNumber}`}
        title="View"
      >
        <Eye className="h-4 w-4" aria-hidden />
      </Link>
      {!closed && (
        <Link
          href={`/purchase-orders/${id}/edit`}
          className={buttonVariants({ variant: "ghost", size: "icon" })}
          aria-label={`Edit ${poNumber}`}
          title="Edit"
        >
          <Pencil className="h-4 w-4" aria-hidden />
        </Link>
      )}
      <a
        href={`/api/documents/purchase_order/${id}/pdf?download=1`}
        className={buttonVariants({ variant: "ghost", size: "icon" })}
        aria-label={`Download ${poNumber} PDF`}
        title="Download PDF"
      >
        <Download className="h-4 w-4" aria-hidden />
      </a>
      {showEmail && !["draft", "pending_approval", "cancelled"].includes(String(status)) && (
        <EmailRowAction type="purchase_order" id={id} number={poNumber} />
      )}
    </div>
  );
}
