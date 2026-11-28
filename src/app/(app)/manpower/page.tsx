import { NoFinanceAccess } from "@/components/finance/bits";
import { AddPersonButton } from "@/components/manpower/people-ui";
import { PeopleTable } from "@/components/manpower/people-table";
import { FilterForm } from "@/components/shared/filter-form";
import { Input, Select } from "@/components/ui/form";
import { Card, PageHeader, Pagination } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { getFinanceAccess } from "@/lib/finance/repo";
import { AVAILABILITY, AVAILABILITY_LABELS, CATEGORIES, CATEGORY_LABELS } from "@/lib/manpower/calc";
import { listPeople } from "@/lib/manpower/repo";

export const metadata = { title: "Manpower" };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ManpowerPage({ searchParams }: PageProps<"/manpower">) {
  const sp = await searchParams;
  const { supabase } = await requireMember();
  const access = await getFinanceAccess(supabase);
  if (!access.any) return <><PageHeader title="Manpower" /><NoFinanceAccess /></>;
  const f = {
    q: one(sp.q).trim().slice(0, 100), category: one(sp.category), city: one(sp.city).trim().slice(0, 60), language: one(sp.language).trim().slice(0, 40),
    minExperience: Number(one(sp.exp)) || 0, availability: one(sp.availability),
  };
  const page = Math.max(1, Math.floor(Number(one(sp.page))) || 1);
  const { rows, total } = await listPeople(supabase, { ...f, page, pageSize: 25 });
  const href = (n: number) => `/manpower?${new URLSearchParams({ ...(f.q && { q: f.q }), ...(f.category && { category: f.category }), ...(f.city && { city: f.city }), ...(f.language && { language: f.language }), ...(f.minExperience && { exp: String(f.minExperience) }), ...(f.availability && { availability: f.availability }), page: String(n) })}`;

  return (
    <>
      <PageHeader title="Manpower" description="One central database of hostesses, promoters, freelancers and supervisors, shared by every project." actions={<AddPersonButton />} />
      <PeopleTable rows={rows} total={total} filters={f} canDelete={access.manage}>
        <FilterForm basePath="/manpower" className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
          <Input aria-label="Search name, mobile number or Manpower ID" name="q" placeholder="Name, mobile or MP-0001" defaultValue={f.q} className="w-56" />
          <Select aria-label="Category" name="category" defaultValue={f.category} className="w-40"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
          <Input aria-label="Location" name="city" placeholder="Location" defaultValue={f.city} className="w-36" />
          <Input aria-label="Language" name="language" placeholder="Language" defaultValue={f.language} className="w-32" />
          <Input aria-label="Minimum years of experience" name="exp" placeholder="Min. exp." inputMode="decimal" defaultValue={f.minExperience || ""} className="w-28" />
          <Select aria-label="Availability" name="availability" defaultValue={f.availability} className="w-44"><option value="">Any availability</option>{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAILABILITY_LABELS[a]}</option>)}</Select>
        </FilterForm>
      </PeopleTable>
      <div className="mt-3"><Card><Pagination page={page} pageSize={25} total={total} hrefFor={href} /></Card></div>
    </>
  );
}
