import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/ids";
import { sanitizeSearch } from "@/lib/lead-filters";
import type { AssignmentStatus, AttendanceStatus, Availability, ManpowerCategory } from "./calc";

export const personCode = (n: number | string) => `MP-${String(n).padStart(4, "0")}`;

export type PersonRow = {
  id: string; code: number; full_name: string; mobile: string; alt_mobile: string; email: string; category: ManpowerCategory; gender: string; city: string;
  languages: string[]; experience_years: number | string; default_daily_rate: number | string; availability: Availability; deleted_at: string | null;
  /** Small square thumbnail for lists. The full photo is loaded only where it is shown large (profile, PDFs). */
  photo_thumb_uri: string | null;
  date_of_birth?: string | null; height_cm?: number | null; education?: string; skills?: string; description?: string; work_experience?: string; additional_info?: string;
  photo_data_uri?: string | null;
};
const LIGHT_COLS = "id, code, full_name, mobile, alt_mobile, email, category, gender, city, languages, experience_years, default_daily_rate, availability, deleted_at, photo_thumb_uri";
const DETAIL_COLS = `${LIGHT_COLS}, date_of_birth, height_cm, education, skills, description, work_experience, additional_info`;
const PERSON_COLS = `${DETAIL_COLS}, photo_data_uri`;

export type PeopleFilters = { light?: boolean; q?: string; category?: string; city?: string; language?: string; minExperience?: number; availability?: string; page?: number; pageSize?: number };

/** Search the central register by name, mobile number or Manpower ID (MP-0012 or 12), filtered by category, city, language, experience, availability. */
export async function listPeople(supabase: SupabaseClient, f: PeopleFilters = {}): Promise<{ rows: PersonRow[]; total: number }> {
  const size = Math.min(Math.max(f.pageSize ?? 50, 1), 200);
  const from = ((f.page ?? 1) - 1) * size;
  let q = supabase.from("manpower_people").select(f.light ? LIGHT_COLS : DETAIL_COLS, { count: "exact" }).is("deleted_at", null);
  const s = sanitizeSearch(f.q ?? "");
  if (s) {
    const parts = [`full_name.ilike.%${s}%`];
    const digits = s.replace(/\D/g, "");
    if (digits.length >= 3) parts.push(`mobile.ilike.%${digits}%`, `alt_mobile.ilike.%${digits}%`);
    const id = /^(?:mp-?)?(\d{1,9})$/i.exec(s);
    if (id) parts.push(`code.eq.${Number(id[1])}`);
    q = q.or(parts.join(","));
  }
  if (f.category) q = q.eq("category", f.category);
  if (f.city) q = q.ilike("city", `%${sanitizeSearch(f.city)}%`);
  if (f.language) q = q.contains("languages", [f.language]);
  if (f.minExperience && f.minExperience > 0) q = q.gte("experience_years", f.minExperience);
  if (f.availability) q = q.eq("availability", f.availability);
  const { data, count, error } = await q.order("full_name").range(from, from + size - 1);
  if (error) throw new Error(manpowerSetupMessage(error));
  return { rows: (data ?? []) as unknown as PersonRow[], total: count ?? 0 };
}

export function manpowerSetupMessage(e: { message: string; code?: string }): string {
  return /manpower_|does not exist|schema cache/i.test(e.message)
    ? "Manpower is not set up yet. Run supabase/migrations/20261130000001_manpower.sql in the Supabase SQL editor."
    : `Could not load manpower: ${e.message}`;
}

export async function getPerson(supabase: SupabaseClient, id: string): Promise<PersonRow | null> {
  if (!isUuid(id)) return null;
  const { data } = await supabase.from("manpower_people").select(PERSON_COLS).eq("id", id).maybeSingle();
  return (data as unknown as PersonRow | null) ?? null;
}

export type AssignmentRow = {
  id: string; project_id: string; person_id: string; role: string; daily_rate: number | string; start_date: string; end_date: string; shift_start: string | null; shift_end: string | null;
  reporting_location: string; reporting_time: string | null; instructions: string; status: AssignmentStatus; replaces_assignment_id: string | null;
  person: Pick<PersonRow, "id" | "code" | "full_name" | "mobile" | "category" | "city" | "photo_thumb_uri"> | null;
};
export type AttendanceRow = { assignment_id: string; work_date: string; status: AttendanceStatus; check_in: string | null; check_out: string | null; notes: string };
export type PaymentRow = {
  id: string; assignment_id: string; kind: "advance" | "payment"; amount: number | string; paid_on: string; method: string; reference: string; notes: string;
  voided_at: string | null; voided_reason: string | null;
};
const ASSIGNMENT_COLS = "id, project_id, person_id, role, daily_rate, start_date, end_date, shift_start, shift_end, reporting_location, reporting_time, instructions, status, replaces_assignment_id, person:manpower_people(id, code, full_name, mobile, category, city, photo_thumb_uri)";

export type ProjectManpower = {
  project: { id: string; name: string; location: string; start_date: string | null; end_date: string | null; manpower_required: number; manpower_budget: number | string; company_name: string };
  assignments: AssignmentRow[]; attendance: AttendanceRow[]; payments: PaymentRow[];
};

/** Everything the project's Manpower tab needs. Payments are empty for people who may not see money (RLS returns no rows). */
export async function getProjectManpower(supabase: SupabaseClient, projectId: string): Promise<ProjectManpower | null> {
  if (!isUuid(projectId)) return null;
  const { data: p, error: pe } = await supabase.from("projects").select("id, name, location, start_date, end_date, manpower_required, manpower_budget, company:companies(name)").eq("id", projectId).maybeSingle();
  if (pe) throw new Error(manpowerSetupMessage(pe));
  if (!p) return null;
  const { data: a, error: ae } = await supabase.from("manpower_assignments").select(ASSIGNMENT_COLS).eq("project_id", projectId).order("start_date").order("created_at");
  if (ae) throw new Error(manpowerSetupMessage(ae));
  const assignments = (a ?? []) as unknown as AssignmentRow[];
  const ids = assignments.map((x) => x.id);
  const [att, pay] = ids.length
    ? await Promise.all([
        supabase.from("manpower_attendance").select("assignment_id, work_date, status, check_in, check_out, notes").in("assignment_id", ids).limit(10000),
        supabase.from("manpower_payments").select("id, assignment_id, kind, amount, paid_on, method, reference, notes, voided_at, voided_reason").in("assignment_id", ids).order("paid_on", { ascending: false }).limit(5000),
      ])
    : [{ data: [] }, { data: [] }];
  const row = p as unknown as { id: string; name: string; location: string; start_date: string | null; end_date: string | null; manpower_required: number; manpower_budget: number | string; company: { name: string } | { name: string }[] | null };
  const company = Array.isArray(row.company) ? row.company[0] : row.company;
  return {
    project: { id: row.id, name: row.name, location: row.location, start_date: row.start_date, end_date: row.end_date, manpower_required: row.manpower_required, manpower_budget: row.manpower_budget, company_name: company?.name ?? "" },
    assignments, attendance: (att.data ?? []) as AttendanceRow[], payments: (pay.data ?? []) as PaymentRow[],
  };
}

export type ConflictRow = { person_id: string; assignment_id: string; project_id: string; project_name: string; start_date: string; end_date: string; shift_start: string | null; shift_end: string | null };

/** Bookings on OTHER projects that overlap these dates/shifts (checks every project, whatever the caller can read). */
export async function findConflicts(
  supabase: SupabaseClient, personIds: string[], start: string, end: string, shiftStart: string | null, shiftEnd: string | null, excludeAssignment: string | null = null,
): Promise<ConflictRow[]> {
  if (!personIds.length) return [];
  const { data, error } = await supabase.rpc("manpower_conflicts", {
    p_person_ids: personIds, p_start: start, p_end: end, p_shift_start: shiftStart, p_shift_end: shiftEnd, p_exclude_assignment: excludeAssignment,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as ConflictRow[];
}

export type PersonHistory = {
  assignments: (AssignmentRow & { project: { id: string; name: string; project_number: number } | null })[];
  attendance: AttendanceRow[]; payments: PaymentRow[];
};

/** A person's full history across every project (what the central profile shows). Reads the same rows the project tabs write. */
export async function getPersonHistory(supabase: SupabaseClient, personId: string): Promise<PersonHistory> {
  const { data: a } = await supabase.from("manpower_assignments").select(`${ASSIGNMENT_COLS}, project:projects(id, name, project_number)`).eq("person_id", personId).order("start_date", { ascending: false });
  const assignments = (a ?? []) as unknown as PersonHistory["assignments"];
  const ids = assignments.map((x) => x.id);
  if (!ids.length) return { assignments, attendance: [], payments: [] };
  const [att, pay] = await Promise.all([
    supabase.from("manpower_attendance").select("assignment_id, work_date, status, check_in, check_out, notes").in("assignment_id", ids).limit(10000),
    supabase.from("manpower_payments").select("id, assignment_id, kind, amount, paid_on, method, reference, notes, voided_at, voided_reason").in("assignment_id", ids).order("paid_on", { ascending: false }).limit(5000),
  ]);
  return { assignments, attendance: (att.data ?? []) as AttendanceRow[], payments: (pay.data ?? []) as PaymentRow[] };
}

/** Profiles for the client-facing PDF catalogue, in the order given. Reads the full photo; contact details are never selected. */
export async function getProfilesForCatalogue(supabase: SupabaseClient, ids: string[]) {
  const clean = [...new Set(ids.filter(isUuid))];
  if (!clean.length) return [];
  const { data } = await supabase.from("manpower_people")
    .select("id, code, full_name, category, city, languages, experience_years, date_of_birth, height_cm, education, skills, description, work_experience, additional_info, photo_data_uri")
    .in("id", clean).is("deleted_at", null);
  const byId = new Map(((data ?? []) as unknown as CatalogueProfile[]).map((p) => [p.id, p]));
  return clean.map((id) => byId.get(id)).filter((p): p is CatalogueProfile => !!p);
}
export type CatalogueProfile = Pick<PersonRow, "id" | "code" | "full_name" | "category" | "city" | "languages" | "experience_years" | "date_of_birth" | "height_cm" | "education" | "skills" | "description" | "work_experience" | "additional_info" | "photo_data_uri">;
