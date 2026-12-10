import Link from "next/link";
import { ArrowDown, ArrowUp, ClipboardList, Plus } from "lucide-react";
import { DocListFilter } from "@/components/documents/list-filter";
import { DocStatusBadge } from "@/components/documents/status-badge";
import { StatCard } from "@/components/finance/bits";
import { PoNumberAction, PoRowActions } from "@/components/purchase-orders/po-row-actions";
import { LinkButton } from "@/components/ui/button";
import { Card, DataTable, EmptyState, PageHeader, Pagination, Td, Th } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { formatDate } from "@/lib/datetime";
import { parseListParams } from "@/lib/documents/repo";
import { formatINR } from "@/lib/format";
import { PO_PAGE_SIZE, PO_SORTS, listPurchaseOrders, poStats } from "@/lib/purchase-orders/repo";
import { PO_STATUSES } from "@/lib/purchase-orders/schemas";

export const metadata = { title: "Purchase Orders" };

export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/purchase-orders">) {
  const sp = await searchParams;
  const p = parseListParams(sp, PO_STATUSES);
  const sortRaw = Array.isArray(sp.sort) ? sp.sort[0] : sp.sort;
  const sort = (PO_SORTS as readonly string[]).includes(sortRaw ?? "") ? (sortRaw as string) : "";
  const { supabase } = await requireMember();
  const [{ rows, total }, stats] = await Promise.all([listPurchaseOrders(supabase, { ...p, sort }), poStats(supabase)]);
  const qs = (over: Record<string, string>) => `/purchase-orders?${new URLSearchParams({ ...(p.q && { q: p.q }), ...(p.status && { status: p.status }), ...(sort && { sort }), ...over })}`;
  const sortLink = (field: "date" | "total", label: string) => {
    const on = sort.replace("-", "") === field, desc = sort === `-${field}`;
    return <Link href={qs({ sort: on && desc ? field : `-${field}`, page: "1" })} className="inline-flex items-center gap-1 hover:text-foreground">{label}{on && (desc ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />)}</Link>;
  };
  const n = (s: string) => String(stats.by[s] ?? 0);

  return (
    <>
      <PageHeader
        title="Purchase Orders"
        description="Orders placed with vendors for your projects, with PDF and email."
        actions={<LinkButton href="/purchase-orders/new" variant="primary"><Plus className="h-4 w-4" aria-hidden />New Purchase Order</LinkButton>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Total POs" value={String(stats.total)} />
        <StatCard label="Draft" value={n("draft")} />
        <StatCard label="Sent" value={n("sent")} />
        <StatCard label="Approved" value={n("approved")} />
        <StatCard label="Completed" value={n("completed")} tone={stats.by.completed ? "good" : "neutral"} />
        <StatCard label="Cancelled" value={n("cancelled")} />
        <StatCard label="Total PO value" value={formatINR(stats.value)} hint="Excludes cancelled" />
      </div>
      <Card>
        <DocListFilter basePath="/purchase-orders" q={p.q} status={p.status} statuses={PO_STATUSES} placeholder="Search PO number, vendor, client, project, reference…" />
        {rows.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={p.q || p.status ? "No purchase orders match" : "No purchase orders yet"}
            description={p.q || p.status ? "Try a different search or filter." : "Create your first purchase order for a vendor."}
            action={!p.q && !p.status ? <LinkButton href="/purchase-orders/new" variant="primary">New Purchase Order</LinkButton> : undefined}
          />
        ) : (
          <>
            <DataTable>
              <thead><tr><Th>PO number</Th><Th>Vendor</Th><Th>Client</Th><Th>Project</Th><Th>{sortLink("date", "PO date")}</Th><Th className="text-right">{sortLink("total", "Total")}</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-muted">
                    <Td>
                      <PoNumberAction
                        id={r.id}
                        poNumber={r.po_number}
                        status={r.status}
                        subtitle={[r.vendor_name, r.project_name].filter(Boolean).join(" · ") || undefined}
                      />
                      {r.reference_number && <p className="text-xs text-muted">Ref. {r.reference_number}</p>}
                    </Td>
                    <Td>{r.vendor_name || "—"}</Td>
                    <Td>{r.client_company || "—"}</Td>
                    <Td>{r.project_id ? <Link href={`/projects/${r.project_id}`} className="hover:underline">{r.project_name || "Project"}</Link> : r.project_name || "—"}</Td>
                    <Td className="whitespace-nowrap text-muted">{formatDate(r.po_date)}</Td>
                    <Td className="text-right tabular-nums">{formatINR(r.grand_total, { exact: true })}</Td>
                    <Td><DocStatusBadge status={r.status} /></Td>
                    <Td className="text-right whitespace-nowrap">
                      <PoRowActions id={r.id} poNumber={r.po_number} status={r.status} showEmail />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            <Pagination page={p.page} pageSize={PO_PAGE_SIZE} total={total} hrefFor={(pg) => qs({ page: String(pg) })} />
          </>
        )}
      </Card>
    </>
  );
}
