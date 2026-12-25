import { NoFinanceAccess } from "@/components/finance/bits";
import { ProjectForm } from "@/components/finance/project-form";
import { PageHeader } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { getFinanceAccess, listLinkableInvoices, listPeople } from "@/lib/finance/repo";
import { getQuotationFull, listLeadOptions } from "@/lib/documents/repo";
import { prefillFromQuotation } from "@/lib/finance/event";

export const metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: PageProps<"/projects/new">) {
  const quotationId = (await searchParams).quotation;
  const { supabase } = await requireMember();
  const access = await getFinanceAccess(supabase);
  if (!access.manage) return <><PageHeader title="New project" /><NoFinanceAccess /></>;
  const quotation = typeof quotationId === "string" ? (await getQuotationFull(supabase, quotationId))?.row : null;
  const prefill = quotation?.status === "accepted" ? prefillFromQuotation(quotation as unknown as Parameters<typeof prefillFromQuotation>[0]) : null;
  const [people, leads, companies, invoices] = await Promise.all([
    listPeople(supabase),
    listLeadOptions(supabase),
    supabase.from("companies").select("id, name").order("name").limit(1000),
    listLinkableInvoices(supabase, null),
  ]);
  return (
    <>
      <PageHeader title="New project" description={prefill ? `Filled in from quotation ${quotation?.number}. Check the details before saving.` : undefined} breadcrumbs={[{ label: "Projects", href: "/projects" }, { label: "New" }]} />
      <ProjectForm
        defaults={{ name: "", company_id: "", lead_id: "", quotation_id: "", category: "", location: "", start_date: "", end_date: "", manager_id: "", status: "planning", approved_value: "0", final_billing_amount: "", notes: "", team: [], priority: "medium", venue: "", description: "", objectives: "", internal_instructions: "",
          ...(prefill && { name: prefill.name, company_id: prefill.company_id, lead_id: prefill.lead_id, quotation_id: prefill.quotation_id, category: prefill.category, location: prefill.location, start_date: prefill.start_date, end_date: prefill.end_date, approved_value: prefill.approved_value || "0" }),
        }}
        companies={(companies.data ?? []).map((c) => ({ id: c.id as string, label: c.name as string }))}
        people={people.map((p) => ({ id: p.id, label: p.full_name || "Unnamed" }))}
        invoices={invoices}
        leads={leads.map((l) => ({ id: l.id, label: `L-${String(l.lead_number).padStart(4, "0")} · ${l.title}` }))}
      />
    </>
  );
}
