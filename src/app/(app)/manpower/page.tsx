import Link from "next/link";
import { FileSpreadsheet, X } from "lucide-react";
import { NoFinanceAccess } from "@/components/finance/bits";
import { AddPersonButton } from "@/components/manpower/people-ui";
import { ShareRegistrationButton } from "@/components/manpower/share-registration";
import { FilterModal } from "@/components/manpower/filter-modal";
import { PeopleTable } from "@/components/manpower/people-table";
import { FilterForm } from "@/components/shared/filter-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Card, PageHeader, Pagination } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { getFinanceAccess } from "@/lib/finance/repo";
import { VERIFICATION_LABELS } from "@/lib/manpower/calc";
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
  const modalOn = [f.category, f.city, f.area, f.language, f.minExperience, f.workMode, f.minSalary, f.maxSalary, f.availability, f.active].filter(Boolean).length;
  const filtersOn = modalOn + (f.q ? 1 : 0);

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
        <FilterForm basePath="/manpower" className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          {(["verification", "category", "city", "area", "language", "availability", "workMode", "active"] as const).map((k) => f[k] ? <input key={k} type="hidden" name={k} value={f[k]} /> : null)}
          {f.minExperience > 0 && <input type="hidden" name="exp" value={f.minExperience} />}
          {f.minSalary > 0 && <input type="hidden" name="minSalary" value={f.minSalary} />}
          {f.maxSalary > 0 && <input type="hidden" name="maxSalary" value={f.maxSalary} />}
          <Input aria-label="Search name, mobile number, location or Manpower ID" name="q" placeholder="Search name, phone, location or MP-0001" defaultValue={f.q} className="w-full sm:w-80" />
          <Button type="submit" variant="primary">Search</Button>
          <FilterModal filters={f} count={modalOn} />
          {filtersOn > 0 && <LinkButton href={f.verification ? `/manpower?verification=${f.verification}` : "/manpower"} variant="ghost"><X className="h-4 w-4" aria-hidden />Clear all</LinkButton>}
        </FilterForm>
      </PeopleTable>
      <div className="mt-3"><Card><Pagination page={page} pageSize={25} total={total} hrefFor={(n) => `/manpower?${qs({ page: String(n) })}`} /></Card></div>
    </>
  );
}
