import { notFound, redirect } from "next/navigation";
import { PoForm } from "@/components/purchase-orders/po-form";
import { PageHeader } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { listLeadOptions } from "@/lib/documents/repo";
import { poValuesFromRows } from "@/lib/purchase-orders/build";
import { getPoFull, getPoPickers } from "@/lib/purchase-orders/repo";
import { isClosed } from "@/lib/purchase-orders/schemas";

export const metadata = { title: "Edit purchase order" };

export default async function EditPurchaseOrderPage({ params }: PageProps<"/purchase-orders/[id]/edit">) {
  const { id } = await params;
  const { supabase } = await requireMember();
  const full = await getPoFull(supabase, id);
  if (!full) notFound();
  if (isClosed(String(full.row.status))) redirect(`/purchase-orders/${id}`);
  const [leads, pickers] = await Promise.all([listLeadOptions(supabase), getPoPickers(supabase)]);
  return (
    <>
      <PageHeader title={`Edit ${full.row.po_number}`} breadcrumbs={[{ label: "Purchase Orders", href: "/purchase-orders" }, { label: full.row.po_number, href: `/purchase-orders/${id}` }, { label: "Edit" }]} />
      <PoForm id={id} number={full.row.po_number} defaults={poValuesFromRows(full.row, full.items)} leads={leads} pickers={pickers} />
    </>
  );
}
