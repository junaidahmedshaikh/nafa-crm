import { ClipboardList, Plus } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DocStatusBadge } from "@/components/documents/status-badge";
import { PoNumberAction, PoRowActions } from "@/components/purchase-orders/po-row-actions";
import { LinkButton } from "@/components/ui/button";
import { Card, CardHeader, DataTable, EmptyState, Td, Th } from "@/components/ui/layout";
import { formatDate } from "@/lib/datetime";
import { formatINR } from "@/lib/format";
import { listPosForProject } from "@/lib/purchase-orders/repo";

/** The "Purchase orders" tab of a project: every PO placed under it, with a shortcut to raise another. */
export async function ProjectPurchaseOrders({ supabase, projectId, canCreate }: { supabase: SupabaseClient; projectId: string; canCreate: boolean }) {
  const rows = await listPosForProject(supabase, projectId);
  const total = rows.filter((r) => r.status !== "cancelled").reduce((t, r) => t + Number(r.grand_total), 0);
  return (
    <Card>
      <CardHeader
        title={`Purchase orders (${rows.length})`}
        action={<span className="flex items-center gap-3">{rows.length > 0 && <span className="text-xs text-muted">Total {formatINR(total, { exact: true })}</span>}{canCreate && <LinkButton href={`/purchase-orders/new?project=${projectId}`} variant="primary" size="sm"><Plus className="h-4 w-4" aria-hidden />New PO</LinkButton>}</span>}
      />
      {rows.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No purchase orders for this project" description="Raise a purchase order for a vendor and it will be listed here." />
      ) : (
        <DataTable>
          <thead><tr><Th>PO number</Th><Th>Vendor</Th><Th>Date</Th><Th className="text-right">Total</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-surface-muted">
                <Td>
                  <PoNumberAction
                    id={r.id}
                    poNumber={r.po_number}
                    status={r.status}
                    subtitle={r.vendor_name || undefined}
                  />
                </Td>
                <Td>{r.vendor_name || "—"}</Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(r.po_date)}</Td>
                <Td className="text-right tabular-nums">{formatINR(r.grand_total, { exact: true })}</Td>
                <Td><DocStatusBadge status={r.status} /></Td>
                <Td className="text-right whitespace-nowrap">
                  <PoRowActions id={r.id} poNumber={r.po_number} status={r.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </Card>
  );
}
