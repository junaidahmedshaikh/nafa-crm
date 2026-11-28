"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { PersonAvatar } from "@/components/manpower/person-avatar";
import { Input, Select } from "@/components/ui/form";
import { searchManpower, type PersonSearchResult } from "@/lib/actions/manpower";
import { AVAILABILITY, AVAILABILITY_LABELS, CATEGORIES, CATEGORY_LABELS } from "@/lib/manpower/calc";
import { personCode } from "@/lib/manpower/repo";
import { cn } from "@/lib/utils";

export type PickerWindow = { start: string; end: string; shift_start: string; shift_end: string; project_id?: string };

/**
 * Searchable list over the central Manpower database. Filters: name / mobile / Manpower ID, category, location, language,
 * minimum experience, availability. When dates are given, people already booked on other projects then are flagged.
 */
export function PersonPicker({
  multi, selected, onChange, window, excludeIds = [], refreshKey = 0, onPeople,
}: {
  multi: boolean; selected: string[]; onChange: (ids: string[]) => void; window?: PickerWindow; excludeIds?: string[]; refreshKey?: number;
  onPeople?: (people: PersonSearchResult[]) => void;
}) {
  const [f, setF] = useState({ q: "", category: "", city: "", language: "", minExperience: "", availability: "" });
  const [rows, setRows] = useState<PersonSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const ticket = useRef(0);
  const winKey = window ? `${window.start}|${window.end}|${window.shift_start}|${window.shift_end}|${window.project_id ?? ""}` : "";
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => {
    const mine = ++ticket.current;
    const t = setTimeout(async () => {
      setLoading(true); setError("");
      const r = await searchManpower({ q: f.q, category: f.category, city: f.city, language: f.language.trim() ? f.language.trim().replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()) : "", minExperience: Number(f.minExperience) || 0, availability: f.availability }, window);
      if (mine !== ticket.current) return;
      setLoading(false);
      if (!r.ok) { setError(r.error); return; }
      setRows(r.data.rows); setTotal(r.data.total); onPeople?.(r.data.rows);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, winKey, refreshKey]);

  const shown = rows.filter((r) => !excludeIds.includes(r.id));
  const toggle = (id: string) => onChange(multi ? (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]) : [id]);

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-6">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted" aria-hidden />
          <Input aria-label="Search by name, mobile number or Manpower ID" placeholder="Name, mobile or MP-0001" value={f.q} onChange={set("q")} className="pl-8" />
        </div>
        <Select aria-label="Category" value={f.category} onChange={set("category")}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
        <Input aria-label="Location" placeholder="Location" value={f.city} onChange={set("city")} />
        <Input aria-label="Language" placeholder="Language" value={f.language} onChange={set("language")} />
        <Input aria-label="Minimum years of experience" placeholder="Min. exp. (yrs)" inputMode="decimal" value={f.minExperience} onChange={set("minExperience")} />
        <Select aria-label="Availability" value={f.availability} onChange={set("availability")} className="sm:col-span-2"><option value="">Any availability</option>{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAILABILITY_LABELS[a]}</option>)}</Select>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="max-h-64 overflow-y-auto rounded-md border border-border" aria-busy={loading}>
        {shown.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted">{loading ? "Searching…" : "No one matches. Adjust the filters or add a new person."}</p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((p) => {
              const on = selected.includes(p.id);
              return (
                <li key={p.id}>
                  <label className={cn("flex cursor-pointer items-start gap-3 px-3 py-2 text-sm hover:bg-surface-muted", on && "bg-surface-muted")}>
                    <input type={multi ? "checkbox" : "radio"} name="picker" className="mt-3 h-4 w-4" checked={on} onChange={() => toggle(p.id)} />
                    <PersonAvatar src={p.photo_thumb_uri} name={p.full_name} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{p.full_name}</span> <span className="text-xs text-muted">{personCode(p.code)} · {CATEGORY_LABELS[p.category]}</span>
                      <span className="block truncate text-xs text-muted">
                        {[p.mobile, p.city, p.languages.join("/"), Number(p.experience_years) ? `${Number(p.experience_years)} yrs` : "", Number(p.default_daily_rate) ? `₹${Number(p.default_daily_rate)}/day` : ""].filter(Boolean).join(" · ")}
                      </span>
                      {p.availability !== "available" && <span className="mr-2 text-xs text-warning">{AVAILABILITY_LABELS[p.availability]}</span>}
                      {p.busy.length > 0 && <span className="text-xs text-danger">Booked: {p.busy.map((b) => b.project_name).join(", ")}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted">{total > rows.length ? `Showing ${rows.length} of ${total} people — narrow the search to see others.` : `${total} ${total === 1 ? "person" : "people"}`}{multi && selected.length > 0 ? ` · ${selected.length} selected` : ""}</p>
    </div>
  );
}
