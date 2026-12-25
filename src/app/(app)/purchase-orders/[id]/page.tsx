import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentSignature } from "@/components/documents/document-signature";
import { DocStatusBadge } from "@/components/documents/status-badge";
import { PoActions } from "@/components/purchase-orders/po-actions";
import { PoExpenseButton } from "@/components/purchase-orders/po-expense-button";
import { getFinanceAccess, listCategories } from "@/lib/finance/repo";
import { Card, CardHeader, DetailList, PageHeader } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { getActivity, getDocSettings, getEmails } from "@/lib/documents/repo";
import { formatINR } from "@/lib/format";
import { getPoFull, getStatusHistory } from "@/lib/purchase-orders/repo";
import { PO_STATUS_LABELS, isClosed, type PoStatus } from "@/lib/purchase-orders/schemas";

export const metadata = { title: "Purchase order" };

export default async function PurchaseOrderDetailPage({ params }: PageProps<"/purchase-orders/[id]">) {
  const { id } = await params;
  const { supabase } = await requireMember();
  const full = await getPoFull(supabase, id);
  if (!full) notFound();
  const { row } = full;
  const status = row.status as PoStatus;
  const settings = await getDocSettings();
  const [history, activity, emails] = await Promise.all([getStatusHistory(supabase, id), getActivity(supabase, "purchase_order", id), getEmails(supabase, "purchase_order", id)]);
  // The error case is a database without the purchase-order expense migration: the button is then hidden.
  const [access, categories, expense] = await Promise.all([
    getFinanceAccess(supabase), listCategories(supabase), supabase.from("expenses").select("id").eq("purchase_order_id", id).is("deleted_at", null).limit(1),
  ]);
  const label = (s: string | null) => (s ? PO_STATUS_LABELS[s as PoStatus] ?? s : "—");

  return (
    <>
      <PageHeader
        title={row.po_number}
        breadcrumbs={[{ label: "Purchase Orders", href: "/purchase-orders" }, { label: row.po_number }]}
        description={[row.vendor_name, row.project_name].filter(Boolean).join(" · ") || undefined}
      />
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <DocStatusBadge status={status} />
          {row.project_id && <span>Project <Link className="underline" href={`/projects/${row.project_id}`}>{row.project_name || "view"}</Link></span>}
          {row.vendor_id && <span>Vendor <Link className="underline" href={`/products-services/vendors/${row.vendor_id}`}>{row.vendor_name}</Link></span>}
          {row.sent_at && <span>Sent {formatDateTime(row.sent_at)}{row.sent_to ? ` to ${row.sent_to}` : ""}</span>}
        </div>
        <PoActions id={id} number={row.po_number} status={status} emails={emails} canApprove={access.role === "admin" || access.role === "management"} />
        {(status === "draft" || status === "pending_approval") && <p className="text-xs text-muted">An administrator or management must approve this order before it can be emailed.</p>}
        {row.project_id && access.manage && !["draft", "pending_approval", "cancelled"].includes(status) && (
          expense.data?.length ? <p className="text-xs text-muted">Added to <Link className="underline" href={`/projects/${row.project_id}?tab=expenses`}>project expenses</Link>.</p>
            : !expense.error && <PoExpenseButton id={id} categories={categories} />
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="overflow-hidden">
          <CardHeader title="Document" action={<span className="text-xs text-muted">Live PDF</span>} />
          <iframe key={String(row.updated_at)} title="Purchase order PDF" src={`/api/documents/purchase_order/${id}/pdf#toolbar=0&navpanes=0`} className="h-[75dvh] min-h-[480px] w-full bg-surface-muted xl:h-[1100px]" />
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Summary" />
            <div className="p-5">
              <DetailList items={[
                { label: "PO total", value: <span className="text-lg font-semibold">{formatINR(row.grand_total, { exact: true })}</span> },
                { label: "PO date", value: formatDate(row.po_date) },
                { label: "Reference", value: row.reference_number || null },
                { label: "Delivery / execution", value: row.delivery_date ? formatDate(row.delivery_date) : null },
                { label: "Valid until", value: row.valid_until ? formatDate(row.valid_until) : null },
                { label: "Client", value: row.client_company || null },
              ]} />
            </div>
          </Card>
          <DocumentSignature
            type="purchase_order" id={id} editable={!isClosed(status)} ready={"signature_mode" in row} mode={row.signature_mode === "off" || row.signature_mode === "custom" ? row.signature_mode : "default"}
            customUri={row.signature_data_uri ?? null} companyHasSignature={!!settings.signature_data_uri} companyOn={settings.show_signature !== false} stamp={row.show_stamp !== false}
          />
          <Card>
            <CardHeader title="Status history" />
            <ol className="space-y-3 p-5">
              {history.map((h) => <li key={h.id} className="text-sm"><p>{h.from_status ? `${label(h.from_status)} → ${label(h.to_status)}` : `Created as ${label(h.to_status)}`}</p><p className="text-xs text-muted">{formatDateTime(h.changed_at)}{h.who?.full_name ? ` · ${h.who.full_name}` : ""}</p></li>)}
              {history.length === 0 && <li className="text-sm text-muted">No status changes yet.</li>}
            </ol>
          </Card>
          <Card>
            <CardHeader title="Activity" />
            <ol className="space-y-3 p-5">
              {activity.map((a) => <li key={a.id} className="text-sm"><p>{a.summary}</p><p className="text-xs text-muted">{formatDateTime(a.created_at)}{a.author?.full_name ? ` · ${a.author.full_name}` : ""}</p></li>)}
              {activity.length === 0 && <li className="text-sm text-muted">No activity yet.</li>}
            </ol>
          </Card>
          {emails.length > 0 && (
            <Card>
              <CardHeader title="Emails" />
              <ul className="divide-y divide-border">{emails.map((e) => (
                <li key={e.id} className="px-5 py-3 text-sm"><p className={e.status === "sent" ? "" : "text-danger"}>{e.status === "sent" ? "Sent" : "Failed"} to {e.to_email}</p><p className="text-xs text-muted">{formatDateTime(e.sent_at)}{e.error ? ` · ${e.error}` : ""}</p></li>
              ))}</ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
