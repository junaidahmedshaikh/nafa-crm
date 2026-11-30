"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { AVAILABILITY, AVAILABILITY_LABELS, CATEGORIES, CATEGORY_LABELS, WORK_MODES, WORK_MODE_LABELS } from "@/lib/manpower/calc";
import type { PeopleFilters } from "@/lib/manpower/repo";

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block space-y-1.5"><span className="text-[13px] font-medium">{label}</span>{children}</label>
);

/** "Filters" button (with a count of what is applied) that opens every filter in a modal. Applying rewrites the URL; the search box and status tab are kept. */
export function FilterModal({ filters, count }: { filters: PeopleFilters; count: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  function go(form: HTMLFormElement | null) {
    const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    params.delete("page");
    for (const k of ["category", "city", "area", "language", "exp", "availability", "workMode", "minSalary", "maxSalary", "active"]) params.delete(k);
    if (form) for (const [k, v] of new FormData(form).entries()) if (typeof v === "string" && v.trim()) params.set(k, v.trim());
    const qs = params.toString();
    router.push(qs ? `/manpower?${qs}` : "/manpower");
    setOpen(false);
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} aria-haspopup="dialog">
        <SlidersHorizontal className="h-4 w-4" aria-hidden />Filters
        {count > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">{count}</span>}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Filter people" description="Narrow the list by category, location, experience, pay and availability." className="max-w-2xl">
        <form onSubmit={(e) => { e.preventDefault(); go(e.currentTarget); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Work category">
              <Select name="category" defaultValue={filters.category}><option value="">All work categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
            </Field>
            <Field label="Active status">
              <Select name="active" defaultValue={filters.active}><option value="">Active &amp; inactive</option><option value="yes">Active</option><option value="no">Inactive</option></Select>
            </Field>
            <Field label="City"><Input name="city" placeholder="e.g. Mumbai" defaultValue={filters.city} /></Field>
            <Field label="Area"><Input name="area" placeholder="e.g. Andheri" defaultValue={filters.area} /></Field>
            <Field label="Language"><Input name="language" placeholder="e.g. Hindi" defaultValue={filters.language} /></Field>
            <Field label="Minimum experience (years)"><Input name="exp" inputMode="decimal" placeholder="0" defaultValue={filters.minExperience || ""} /></Field>
            <Field label="Min daily rate (₹)"><Input name="minSalary" inputMode="decimal" placeholder="0" defaultValue={filters.minSalary || ""} /></Field>
            <Field label="Max daily rate (₹)"><Input name="maxSalary" inputMode="decimal" placeholder="Any" defaultValue={filters.maxSalary || ""} /></Field>
            <Field label="Work type">
              <Select name="workMode" defaultValue={filters.workMode}><option value="">Any</option>{WORK_MODES.map((m) => <option key={m} value={m}>{WORK_MODE_LABELS[m]}</option>)}</Select>
            </Field>
            <Field label="Currently">
              <Select name="availability" defaultValue={filters.availability}><option value="">Any status</option>{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAILABILITY_LABELS[a]}</option>)}</Select>
            </Field>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={() => go(null)}><X className="h-4 w-4" aria-hidden />Clear all</Button>
            <div className="flex gap-2"><Button type="button" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="primary">Apply filters</Button></div>
          </div>
        </form>
      </Modal>
    </>
  );
}
