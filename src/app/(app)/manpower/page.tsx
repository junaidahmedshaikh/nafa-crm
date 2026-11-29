import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { NoFinanceAccess } from "@/components/finance/bits";
import { AddPersonButton } from "@/components/manpower/people-ui";
import { ShareRegistrationButton } from "@/components/manpower/share-registration";
import { PeopleTable } from "@/components/manpower/people-table";
import { FilterForm } from "@/components/shared/filter-form";
import { LinkButton } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, PageHeader, Pagination } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { getFinanceAccess } from "@/lib/finance/repo";
import { AVAILABILITY, AVAILABILITY_LABELS, CATEGORIES, CATEGORY_LABELS, VERIFICATION_LABELS, WORK_MODES, WORK_MODE_LABELS } from "@/lib/manpower/calc";
import { listPeople } from "@/lib/manpower/repo";
import { cn } from "@/lib/utils";

export const metadata = { title: "Manpower Management" };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ManpowerPage({ searchParams }: PageProps<"/manpower">) {
  const sp = await searchParams;
  const { supabase } = await requireMember();
  const access = await getFinanceAccess(supabase);
  if (!access.any) return <><PageHeader title="Manpower Management" /><NoFinanceAccess /></>;
  const f = {
    q: one(sp.q).trim().slice(0, 100), category: one(sp.category), city: one(sp.city).trim().slice(0, 60), area: one(sp.area).trim().slice(0, 60), language: one(sp.language).trim().slice(0, 40),
    minExperience: Number(one(sp.exp)) || 0, availability: one(sp.availability), workMode: one(sp.workMode),
    minSalary: Number(one(sp.minSalary)) || 0, maxSalary: Number(one(sp.maxSalary)) || 0, verification: one(sp.verification), active: one(sp.active),
  };
  const page = Math.max(1, Math.floor(Number(one(sp.page))) || 1);
  const [{ rows, total }, pending] = await Promise.all([
    listPeople(supabase, { ...f, page, pageSize: 25 }),
    supabase.from("manpower_people").select("id", { count: "exact", head: true }).eq("verification_status", "pending").is("deleted_at", null),
  ]);

  /** The current filters as a query string (optionally overriding some), so pagination, export and the status tabs all keep them. */
  const qs = (over: Record<string, string | undefined> = {}) => {
    const base: Record<string, string> = {
      q: f.q, category: f.category, city: f.city, area: f.area, language: f.language, exp: f.minExperience ? String(f.minExperience) : "", availability: f.availability, workMode: f.workMode,
      minSalary: f.minSalary ? String(f.minSalary) : "", maxSalary: f.maxSalary ? String(f.maxSalary) : "", verification: f.verification, active: f.active,
    };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...over })) if (v) p.set(k, v);
    return p.toString();
  };
  const tab = (value: string, label: string, badge?: number) => (
    <Link key={value || "all"} href={`/manpower?${qs({ verification: value, page: undefined })}`} aria-current={f.verification === value ? "page" : undefined}
      className={cn("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium", f.verification === value ? "bg-surface-muted text-foreground" : "text-muted hover:text-foreground")}>
      {label}{badge ? <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning">{badge}</span> : null}
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Manpower Management"
        description="One central database of event manpower, shared by every project. People register themselves at /manpower-registration."
        actions={<><ShareRegistrationButton />{access.manage && <LinkButton href={`/api/manpower/export?${qs()}`} variant="outline"><FileSpreadsheet className="h-4 w-4" aria-hidden />Export to Excel</LinkButton>}<AddPersonButton /></>}
      />
      <nav aria-label="Verification status" className="mb-3 flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
        {tab("", "All")}{tab("pending", VERIFICATION_LABELS.pending, pending.count ?? 0)}{tab("approved", VERIFICATION_LABELS.approved)}{tab("rejected", VERIFICATION_LABELS.rejected)}
      </nav>
      <PeopleTable rows={rows} total={total} filters={f} canDelete={access.manage} canManage={access.manage}>
        <FilterForm basePath="/manpower" className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
          {f.verification && <input type="hidden" name="verification" value={f.verification} />}
          <Input aria-label="Search name, mobile number, location or Manpower ID" name="q" placeholder="Name, phone, location or MP-0001" defaultValue={f.q} className="w-64" />
          <Select aria-label="Work category" name="category" defaultValue={f.category} className="w-44"><option value="">All work categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
          <Input aria-label="City" name="city" placeholder="City" defaultValue={f.city} className="w-32" />
          <Input aria-label="Area" name="area" placeholder="Area" defaultValue={f.area} className="w-32" />
          <Input aria-label="Language" name="language" placeholder="Language" defaultValue={f.language} className="w-28" />
          <Input aria-label="Minimum years of experience" name="exp" placeholder="Min. exp. (yrs)" inputMode="decimal" defaultValue={f.minExperience || ""} className="w-32" />
          <Input aria-label="Minimum expected daily salary" name="minSalary" placeholder="Min ₹/day" inputMode="decimal" defaultValue={f.minSalary || ""} className="w-28" />
          <Input aria-label="Maximum expected daily salary" name="maxSalary" placeholder="Max ₹/day" inputMode="decimal" defaultValue={f.maxSalary || ""} className="w-28" />
          <Select aria-label="Availability" name="workMode" defaultValue={f.workMode} className="w-40"><option value="">Any availability</option>{WORK_MODES.map((m) => <option key={m} value={m}>{WORK_MODE_LABELS[m]}</option>)}</Select>
          <Select aria-label="Currently" name="availability" defaultValue={f.availability} className="w-44"><option value="">Any current status</option>{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAILABILITY_LABELS[a]}</option>)}</Select>
          <Select aria-label="Active status" name="active" defaultValue={f.active} className="w-32"><option value="">Active &amp; inactive</option><option value="yes">Active</option><option value="no">Inactive</option></Select>
        </FilterForm>
      </PeopleTable>
      <div className="mt-3"><Card><Pagination page={page} pageSize={25} total={total} hrefFor={(n) => `/manpower?${qs({ page: String(n) })}`} /></Card></div>
    </>
  );
}
