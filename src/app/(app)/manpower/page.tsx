import Link from "next/link";
import { FileSpreadsheet, SlidersHorizontal, X } from "lucide-react";
import { NoFinanceAccess } from "@/components/finance/bits";
import { AddPersonButton } from "@/components/manpower/people-ui";
import { ShareRegistrationButton } from "@/components/manpower/share-registration";
import { PeopleTable } from "@/components/manpower/people-table";
import { FilterForm } from "@/components/shared/filter-form";
import { Button, LinkButton } from "@/components/ui/button";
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
  const countOf = (status?: string) => {
    let q = supabase.from("manpower_people").select("id", { count: "exact", head: true }).is("deleted_at", null);
    if (status) q = q.eq("verification_status", status);
    return q;
  };
  const [{ rows, total }, pending, approved, rejected, everyone] = await Promise.all([
    listPeople(supabase, { ...f, page, pageSize: 25 }),
    countOf("pending"), countOf("approved"), countOf("rejected"), countOf(),
  ]);
  const counts = { pending: pending.count ?? 0, approved: approved.count ?? 0, rejected: rejected.count ?? 0, all: everyone.count ?? 0 };
  // Filters beyond the everyday three live in a collapsible panel; show how many are on so nothing is hidden by surprise.
  const advancedOn = [f.area, f.language, f.minExperience, f.workMode, f.minSalary, f.maxSalary, f.availability, f.active].filter(Boolean).length;
  const filtersOn = advancedOn + [f.q, f.category, f.city].filter(Boolean).length;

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
  const tab = (value: string, label: string, count: number, highlight = false) => (
    <Link key={value || "all"} href={`/manpower?${qs({ verification: value, page: undefined })}`} aria-current={f.verification === value ? "page" : undefined}
      className={cn("inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors", f.verification === value ? "bg-surface-muted text-foreground shadow-sm" : "text-muted hover:bg-surface-muted/60 hover:text-foreground")}>
      {label}
      <span className={cn("min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums", highlight && count ? "bg-warning-soft text-warning" : "bg-foreground/10 text-muted")}>{count}</span>
    </Link>
  );
  const stat = (label: string, value: number, href: string, tone = "text-foreground") => (
    <Link href={href} className="rounded-lg border border-border bg-surface px-4 py-3 transition-colors hover:bg-surface-muted/50">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-0.5 text-2xl font-semibold tabular-nums", tone)}>{value}</p>
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Manpower Management"
        description="One central database of event manpower, shared by every project. People register themselves at /manpower-registration."
        actions={<><ShareRegistrationButton />{access.manage && <LinkButton href={`/api/manpower/export?${qs()}`} variant="outline"><FileSpreadsheet className="h-4 w-4" aria-hidden />Export to Excel</LinkButton>}<AddPersonButton /></>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stat("Total people", counts.all, "/manpower")}
        {stat("Awaiting review", counts.pending, "/manpower?verification=pending", counts.pending ? "text-warning" : "text-foreground")}
        {stat("Approved", counts.approved, "/manpower?verification=approved", "text-success")}
        {stat("Rejected", counts.rejected, "/manpower?verification=rejected")}
      </div>
      <nav aria-label="Verification status" className="mb-3 flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
        {tab("", "All", counts.all)}{tab("pending", VERIFICATION_LABELS.pending, counts.pending, true)}{tab("approved", VERIFICATION_LABELS.approved, counts.approved)}{tab("rejected", VERIFICATION_LABELS.rejected, counts.rejected)}
      </nav>
      <PeopleTable rows={rows} total={total} filters={f} canDelete={access.manage} canManage={access.manage} clearHref={f.verification ? `/manpower?verification=${f.verification}` : "/manpower"} filtersOn={filtersOn > 0}>
        <FilterForm basePath="/manpower" className="border-b border-border px-4 py-3">
          {f.verification && <input type="hidden" name="verification" value={f.verification} />}
          <div className="flex flex-wrap items-end gap-2">
            <Input aria-label="Search name, mobile number, location or Manpower ID" name="q" placeholder="Search name, phone, location or MP-0001" defaultValue={f.q} className="w-full sm:w-72" />
            <Select aria-label="Work category" name="category" defaultValue={f.category} className="w-full sm:w-48"><option value="">All work categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
            <Input aria-label="City" name="city" placeholder="City" defaultValue={f.city} className="w-full sm:w-36" />
            <Button type="submit" variant="primary">Search</Button>
            {filtersOn > 0 && <LinkButton href={f.verification ? `/manpower?verification=${f.verification}` : "/manpower"} variant="ghost"><X className="h-4 w-4" aria-hidden />Clear filters</LinkButton>}
          </div>
          <details className="group mt-3" open={advancedOn > 0}>
            <summary className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-md py-1 text-sm font-medium text-muted hover:text-foreground">
              <SlidersHorizontal className="h-4 w-4" aria-hidden />More filters
              {advancedOn > 0 && <span className="rounded-full bg-foreground/10 px-1.5 text-[11px] font-semibold tabular-nums text-foreground">{advancedOn}</span>}
            </summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Input aria-label="Area" name="area" placeholder="Area" defaultValue={f.area} />
              <Input aria-label="Language" name="language" placeholder="Language" defaultValue={f.language} />
              <Input aria-label="Minimum years of experience" name="exp" placeholder="Min. experience (yrs)" inputMode="decimal" defaultValue={f.minExperience || ""} />
              <Select aria-label="Active status" name="active" defaultValue={f.active}><option value="">Active &amp; inactive</option><option value="yes">Active</option><option value="no">Inactive</option></Select>
              <Input aria-label="Minimum expected daily salary" name="minSalary" placeholder="Min ₹/day" inputMode="decimal" defaultValue={f.minSalary || ""} />
              <Input aria-label="Maximum expected daily salary" name="maxSalary" placeholder="Max ₹/day" inputMode="decimal" defaultValue={f.maxSalary || ""} />
              <Select aria-label="Availability" name="workMode" defaultValue={f.workMode}><option value="">Any availability</option>{WORK_MODES.map((m) => <option key={m} value={m}>{WORK_MODE_LABELS[m]}</option>)}</Select>
              <Select aria-label="Currently" name="availability" defaultValue={f.availability}><option value="">Any current status</option>{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAILABILITY_LABELS[a]}</option>)}</Select>
            </div>
          </details>
        </FilterForm>
      </PeopleTable>
      <div className="mt-3"><Card><Pagination page={page} pageSize={25} total={total} hrefFor={(n) => `/manpower?${qs({ page: String(n) })}`} /></Card></div>
    </>
  );
}
