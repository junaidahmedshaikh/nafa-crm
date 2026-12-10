import { PoForm } from "@/components/purchase-orders/po-form";
import { PageHeader } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { listLeadOptions, getNextDocumentNumber, todayIST } from "@/lib/documents/repo";
import { newPoValues } from "@/lib/purchase-orders/build";
import { getPoPickers } from "@/lib/purchase-orders/repo";

export const metadata = { title: "New purchase order" };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function NewPurchaseOrderPage({ searchParams }: PageProps<"/purchase-orders/new">) {
  const sp = await searchParams;
  const { supabase } = await requireMember();
  const [leads, pickers, nextNumber] = await Promise.all([
    listLeadOptions(supabase),
    getPoPickers(supabase),
    getNextDocumentNumber(supabase, "purchase_order"),
  ]);
  const v = newPoValues(todayIST());
  // Arriving from a project or a vendor page pre-fills those details (the user can still change everything).
  const project = pickers.projects.find((x) => x.id === one(sp.project));
  const vendor = pickers.vendors.find((x) => x.id === one(sp.vendor));
  if (project) {
    const co = pickers.companies.find((c) => c.id === project.company_id);
    Object.assign(v, { project_id: project.id, project_name: project.name, delivery_date: project.start_date ?? "", lead_id: project.lead_id ?? "" });
    if (co) Object.assign(v, { company_id: co.id, contact_id: co.contact_id ?? "", client_company: co.name, client_name: co.contact_name, client_email: co.email, client_phone: co.phone, client_address: co.address });
  }
  if (vendor) Object.assign(v, { vendor_id: vendor.id, vendor_name: vendor.name, vendor_gstin: vendor.gstin, vendor_email: vendor.email, vendor_phone: vendor.phone });
  return (
    <>
      <PageHeader
        title={`New purchase order · ${nextNumber}`}
        breadcrumbs={[{ label: "Purchase Orders", href: "/purchase-orders" }, { label: "New" }]}
        description={`Next allocated PO number: ${nextNumber}. Assigned automatically when you save.`}
      />
      <PoForm defaults={v} leads={leads} pickers={pickers} nextNumber={nextNumber} />
    </>
  );
}
