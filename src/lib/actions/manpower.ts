"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { authorized } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";
import { fail, friendlyDbError, isUuid, refresh } from "@/lib/actions/util";
import { fieldErrorsFrom } from "@/lib/validation/common";
import { todayIST } from "@/lib/documents/repo";
import { timeLabel } from "@/lib/manpower/calc";
import { checkPhotoUri, GALLERY, PHOTO_FULL, PHOTO_THUMB } from "@/lib/manpower/photo";
import { findConflicts, getGallery, listPeople, personCode, type ConflictRow, type PeopleFilters, type PersonRow } from "@/lib/manpower/repo";
import {
  assignInputSchema, assignmentEditSchema, attendanceInputSchema, manpowerPaymentSchema, personSchema, shiftEditSchema,
  type AssignInput, type AssignmentEditInput, type AttendanceInput, type ManpowerPaymentInput, type PersonInput,
} from "@/lib/manpower/schemas";

const DB_MESSAGES: Record<string, string> = {
  DATE_OUTSIDE_ASSIGNMENT: "Attendance can only be marked on a day within the person's assignment dates.",
  ASSIGNMENT_CLOSED: "This assignment is closed (declined, replaced or removed), so it cannot take attendance.",
  PAYMENT_EXCEEDS_ASSIGNMENT: "That would pay more than this assignment can possibly be worth (daily rate × every day of the assignment).",
  PAYMENT_IMMUTABLE: "Payments cannot be edited. Void the payment and record a new one.",
  NOT_AUTHORISED: "You do not have permission to do that.",
  TOO_MANY_PHOTOS: "A profile can have at most 8 extra photos.",
};
function dbMessage(error: { code?: string; message: string }): string {
  const code = /^[A-Z_]+/.exec(error.message)?.[0];
  if (code && DB_MESSAGES[code]) return DB_MESSAGES[code];
  if (error.code === "23505") return /mobile/.test(error.message) ? "A person with this mobile number is already in the Manpower database." : "This person is already assigned to the project.";
  if (/manpower_|schema cache|does not exist/i.test(error.message)) return "Manpower is not set up yet. Run supabase/migrations/20261130000001_manpower.sql in the Supabase SQL editor.";
  return friendlyDbError(error);
}

const paths = (projectId?: string, personId?: string) => ["/manpower", ...(projectId ? [`/projects/${projectId}`] : []), ...(personId ? [`/manpower/${personId}`] : [])];
const titleCase = (s: string) => s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());

// ---------------------------------------------------------------------------
// Central register
// ---------------------------------------------------------------------------
export async function savePerson(values: PersonInput, id?: string): Promise<ActionResult<{ id: string; label: string }>> {
  return authorized<{ id: string; label: string }>(async ({ supabase }) => {
    const parsed = personSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    if (id && !isUuid(id)) return fail("Person not found.");
    const { photo_action, photo_data_uri, photo_thumb_uri, gallery_add, gallery_remove, ...fields } = parsed.data;
    const row: Record<string, unknown> = { ...fields, languages: fields.languages.map(titleCase), city: fields.city ? titleCase(fields.city) : "" };
    for (const g of gallery_add ?? []) { const bad = checkPhotoUri(g, GALLERY.maxBytes); if (bad) return fail(bad, { gallery: bad }); }
    if (photo_action === "set") {
      const bad = checkPhotoUri(photo_data_uri, PHOTO_FULL.maxBytes) ?? checkPhotoUri(photo_thumb_uri, PHOTO_THUMB.maxBytes);
      if (bad) return fail(bad, { photo: bad });
      row.photo_data_uri = photo_data_uri; row.photo_thumb_uri = photo_thumb_uri;
    } else if (photo_action === "remove") { row.photo_data_uri = null; row.photo_thumb_uri = null; }
    if (id) {
      const { data, error } = await supabase.from("manpower_people").update(row).eq("id", id).select("id, code, full_name").maybeSingle();
      if (error) return fail(dbMessage(error), error.code === "23505" ? { mobile: "Already in the database" } : undefined);
      if (!data) return fail("Person not found.");
      const g = await applyGallery(supabase, id, gallery_add ?? [], gallery_remove ?? []);
      if (g) return fail(`Saved, but the extra photos were not updated: ${g}`, { gallery: g });
      refresh(paths(undefined, id));
      return { ok: true, data: { id, label: `${data.full_name} (${personCode(data.code)})` } };
    }
    const { data, error } = await supabase.from("manpower_people").insert(row).select("id, code, full_name").single();
    if (error) return fail(dbMessage(error), error.code === "23505" ? { mobile: "Already in the database" } : undefined);
    const g = await applyGallery(supabase, data.id as string, gallery_add ?? [], []);
    if (g) return fail(`The person was added, but the extra photos were not saved: ${g}. Open their profile to add them again.`, { gallery: g });
    refresh(paths());
    return { ok: true, data: { id: data.id as string, label: `${data.full_name} (${personCode(data.code)})` } };
  });
}

/** Adds and removes extra photos, never leaving a person with more than the allowed number. Returns an error message or null. */
async function applyGallery(supabase: SupabaseClient, personId: string, add: string[], remove: string[]): Promise<string | null> {
  if (!add.length && !remove.length) return null;
  const current = await getGallery(supabase, personId);
  const keep = current.filter((p) => !remove.includes(p.id));
  if (keep.length + add.length > GALLERY.max) return `A profile can have at most ${GALLERY.max} extra photos.`;
  if (remove.length) {
    const { error } = await supabase.from("manpower_photos").delete().eq("person_id", personId).in("id", remove);
    if (error) return dbMessage(error);
  }
  if (add.length) {
    const { error } = await supabase.from("manpower_photos").insert(add.map((data_uri, i) => ({ person_id: personId, data_uri, position: keep.length + i })));
    if (error) return dbMessage(error);
  }
  return null;
}

/** The extra photos of one person (loaded when the edit form opens, so list pages never carry them). */
export async function getPersonGallery(personId: string): Promise<ActionResult<{ photos: { id: string; data_uri: string }[] }>> {
  return authorized<{ photos: { id: string; data_uri: string }[] }>(async ({ supabase }) => ({ ok: true, data: { photos: await getGallery(supabase, personId) } }));
}

export async function deletePerson(id: string): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id)) return fail("Person not found.");
    const { count } = await supabase.from("manpower_assignments").select("id", { count: "exact", head: true }).eq("person_id", id).in("status", ["pending", "confirmed"]);
    if (count) return fail("This person has active project assignments. Remove or replace them first.");
    const { data, error } = await supabase.from("manpower_people").update({ deleted_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
    if (error) return fail(dbMessage(error));
    if (!data) return fail("Person not found.");
    refresh(paths(undefined, id));
    return { ok: true };
  });
}

export type PersonSearchResult = PersonRow & { busy: ConflictRow[] };

/** Search the central register for the Add Manpower picker; with dates given, flags people already booked on those dates elsewhere. */
export async function searchManpower(
  filters: PeopleFilters, window?: { start: string; end: string; shift_start: string; shift_end: string; project_id?: string },
): Promise<ActionResult<{ rows: PersonSearchResult[]; total: number }>> {
  return authorized<{ rows: PersonSearchResult[]; total: number }>(async ({ supabase }) => {
    const { rows, total } = await listPeople(supabase, { ...filters, pageSize: 60, light: true, assignable: true });
    let busy: ConflictRow[] = [];
    if (window && /^\d{4}-\d{2}-\d{2}$/.test(window.start) && /^\d{4}-\d{2}-\d{2}$/.test(window.end) && window.end >= window.start) {
      busy = await findConflicts(supabase, rows.map((r) => r.id), window.start, window.end, window.shift_start || null, window.shift_end || null).catch(() => []);
    }
    return { ok: true, data: { rows: rows.map((r) => ({ ...r, busy: busy.filter((b) => b.person_id === r.id && b.project_id !== window?.project_id) })), total } };
  });
}

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------
function conflictText(c: ConflictRow[], names: Map<string, string>): string {
  return c.map((x) => `${names.get(x.person_id) ?? "A person"} is already booked on “${x.project_name}” (${x.start_date}${x.end_date !== x.start_date ? ` to ${x.end_date}` : ""}${x.shift_start ? `, ${timeLabel(x.shift_start)}–${timeLabel(x.shift_end)}` : ""})`).join("; ");
}

async function nameMap(supabase: SupabaseClient, ids: string[]) {
  const { data } = await supabase.from("manpower_people").select("id, full_name, availability, verification_status, is_active").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id as string, p as { id: string; full_name: string; availability: string; verification_status: string; is_active: boolean }]));
}

export async function assignManpower(values: AssignInput): Promise<ActionResult<{ count: number }>> {
  return authorized<{ count: number }>(async ({ supabase }) => {
    const parsed = assignInputSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    const { person_ids, allow_double_booking, project_id, ...a } = parsed.data;
    const { data: proj } = await supabase.from("projects").select("id, deleted_at, status").eq("id", project_id).maybeSingle();
    if (!proj || proj.deleted_at) return fail("This project no longer exists.");
    if (proj.status === "cancelled") return fail("This project is cancelled, so people cannot be assigned to it.");
    const ids = [...new Set(person_ids)];
    const people = await nameMap(supabase, ids);
    if (people.size !== ids.length) return fail("One of the selected people no longer exists. Refresh and try again.");
    const notReady = [...people.values()].filter((p) => p.verification_status !== "approved" || !p.is_active);
    if (notReady.length) return fail(`${notReady.map((p) => p.full_name).join(", ")} ${notReady.length > 1 ? "are" : "is"} not approved and active yet, so cannot be assigned. Approve the profile first.`);
    if (!allow_double_booking) {
      const unavailable = ids.filter((i) => people.get(i)?.availability === "unavailable");
      const conflicts = await findConflicts(supabase, ids, a.start_date, a.end_date, a.shift_start, a.shift_end);
      const names = new Map([...people].map(([k, v]) => [k, v.full_name]));
      const msgs = [
        ...(unavailable.length ? [`${unavailable.map((i) => names.get(i)).join(", ")} ${unavailable.length > 1 ? "are" : "is"} marked unavailable`] : []),
        ...(conflicts.length ? [conflictText(conflicts, names)] : []),
      ];
      if (msgs.length) return fail(msgs.join("; "), undefined, "CONFLICT");
    }
    const { error } = await supabase.from("manpower_assignments").insert(ids.map((person_id) => ({ ...a, project_id, person_id, status: "confirmed" })));
    if (error) return fail(dbMessage(error));
    refresh(paths(project_id));
    return { ok: true, data: { count: ids.length } };
  });
}

async function loadAssignment(supabase: SupabaseClient, id: string) {
  if (!isUuid(id)) return null;
  const { data } = await supabase.from("manpower_assignments").select("id, project_id, person_id, role, daily_rate, start_date, end_date, shift_start, shift_end, reporting_location, reporting_time, instructions, status, person:manpower_people(full_name)").eq("id", id).maybeSingle();
  return data as unknown as { id: string; project_id: string; person_id: string; role: string; daily_rate: number; start_date: string; end_date: string; shift_start: string | null; shift_end: string | null; reporting_location: string; reporting_time: string | null; instructions: string; status: string; person: { full_name: string } | null } | null;
}

export async function updateAssignment(id: string, values: AssignmentEditInput & { allow_double_booking?: boolean }): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    const parsed = assignmentEditSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    const cur = await loadAssignment(supabase, id);
    if (!cur) return fail("Assignment not found.");
    if (!["pending", "confirmed"].includes(cur.status)) return fail("Only an active assignment can be edited.");
    const a = parsed.data;
    const moved = a.start_date !== cur.start_date || a.end_date !== cur.end_date || a.shift_start !== (cur.shift_start?.slice(0, 5) ?? null) || a.shift_end !== (cur.shift_end?.slice(0, 5) ?? null);
    if (moved && !values.allow_double_booking) {
      const c = await findConflicts(supabase, [cur.person_id], a.start_date, a.end_date, a.shift_start, a.shift_end, id);
      if (c.length) return fail(conflictText(c, new Map([[cur.person_id, cur.person?.full_name ?? "This person"]])), undefined, "CONFLICT");
    }
    // Dates may not shrink past a day that already has attendance or past money already paid.
    const { data: outside } = await supabase.from("manpower_attendance").select("work_date").eq("assignment_id", id).or(`work_date.lt.${a.start_date},work_date.gt.${a.end_date}`).limit(1);
    if (outside?.length) return fail(`Attendance is already recorded on ${outside[0].work_date}, outside the new dates. Keep the dates that cover it.`, { end_date: "Excludes a recorded day" });
    const { error } = await supabase.from("manpower_assignments").update(a).eq("id", id);
    if (error) return fail(dbMessage(error));
    refresh(paths(cur.project_id, cur.person_id));
    return { ok: true };
  });
}

export async function changeShift(id: string, values: { shift_start: string; shift_end: string; reporting_time: string; reporting_location: string; allow_double_booking?: boolean }): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    const parsed = shiftEditSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    const cur = await loadAssignment(supabase, id);
    if (!cur) return fail("Assignment not found.");
    if (!["pending", "confirmed"].includes(cur.status)) return fail("Only an active assignment can change shift.");
    const s = parsed.data;
    if (!values.allow_double_booking && s.shift_start && s.shift_end) {
      const c = await findConflicts(supabase, [cur.person_id], cur.start_date, cur.end_date, s.shift_start, s.shift_end, id);
      if (c.length) return fail(conflictText(c, new Map([[cur.person_id, cur.person?.full_name ?? "This person"]])), undefined, "CONFLICT");
    }
    const { error } = await supabase.from("manpower_assignments").update(s).eq("id", id);
    if (error) return fail(dbMessage(error));
    refresh(paths(cur.project_id, cur.person_id));
    return { ok: true };
  });
}

export async function setAssignmentStatus(id: string, status: "pending" | "confirmed" | "declined"): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!["pending", "confirmed", "declined"].includes(status)) return fail("Invalid status.");
    const cur = await loadAssignment(supabase, id);
    if (!cur) return fail("Assignment not found.");
    if (!["pending", "confirmed", "declined"].includes(cur.status)) return fail("This assignment is closed.");
    const { error } = await supabase.from("manpower_assignments").update({ status }).eq("id", id);
    if (error) return fail(dbMessage(error));
    refresh(paths(cur.project_id, cur.person_id));
    return { ok: true };
  });
}

/** Closes the old assignment (status "replaced") and gives the same role, rate and shift to a new person from a date onwards. */
export async function replaceAssignment(id: string, v: { new_person_id: string; from_date: string; allow_double_booking?: boolean }): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(v.new_person_id)) return fail("Choose who is replacing them.", { new_person_id: "Choose a person" });
    const cur = await loadAssignment(supabase, id);
    if (!cur) return fail("Assignment not found.");
    if (!["pending", "confirmed", "declined"].includes(cur.status)) return fail("This assignment is already closed.");
    if (v.new_person_id === cur.person_id) return fail("Choose a different person.", { new_person_id: "Same person" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.from_date)) return fail("Enter the date the replacement starts.", { from_date: "Enter a date" });
    const from = v.from_date < cur.start_date ? cur.start_date : v.from_date;
    if (from > cur.end_date) return fail("The replacement start date is after the assignment ends.", { from_date: "After the assignment end" });
    const people = await nameMap(supabase, [v.new_person_id]);
    const np = people.get(v.new_person_id);
    if (!np) return fail("That person no longer exists.");
    if (np.verification_status !== "approved" || !np.is_active) return fail(`${np.full_name} is not approved and active, so cannot be assigned.`, { new_person_id: "Not approved / inactive" });
    if (!v.allow_double_booking) {
      const c = await findConflicts(supabase, [v.new_person_id], from, cur.end_date, cur.shift_start, cur.shift_end);
      const msgs = [...(np.availability === "unavailable" ? [`${np.full_name} is marked unavailable`] : []), ...(c.length ? [conflictText(c, new Map([[np.id, np.full_name]]))] : [])];
      if (msgs.length) return fail(msgs.join("; "), undefined, "CONFLICT");
    }
    // Days before the replacement date stay with the original person (their attendance and pay are kept).
    const keepsEarlierDays = from > cur.start_date;
    const dayBefore = new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const { error: e1 } = await supabase.from("manpower_assignments").update(keepsEarlierDays ? { status: "replaced", end_date: dayBefore } : { status: "replaced" }).eq("id", id);
    if (e1) return fail(dbMessage(e1));
    const { error: e2 } = await supabase.from("manpower_assignments").insert({
      project_id: cur.project_id, person_id: v.new_person_id, role: cur.role, daily_rate: cur.daily_rate, start_date: from, end_date: cur.end_date, shift_start: cur.shift_start, shift_end: cur.shift_end,
      reporting_location: cur.reporting_location, reporting_time: cur.reporting_time, instructions: cur.instructions, status: "confirmed", replaces_assignment_id: id,
    });
    if (e2) {
      await supabase.from("manpower_assignments").update({ status: cur.status, end_date: cur.end_date }).eq("id", id); // put it back
      return fail(dbMessage(e2));
    }
    refresh(paths(cur.project_id, cur.person_id));
    refresh(paths(undefined, v.new_person_id));
    return { ok: true };
  });
}

export async function removeAssignment(id: string): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    const cur = await loadAssignment(supabase, id);
    if (!cur) return fail("Assignment not found.");
    if (!["pending", "confirmed", "declined"].includes(cur.status)) return fail("This assignment is already closed.");
    // Kept as history (removed), never deleted: attendance and payments recorded against it stay on the person's profile.
    const { error } = await supabase.from("manpower_assignments").update({ status: "removed" }).eq("id", id);
    if (error) return fail(dbMessage(error));
    refresh(paths(cur.project_id, cur.person_id));
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------
export async function markAttendance(projectId: string, values: AttendanceInput): Promise<ActionResult<{ saved: number }>> {
  return authorized<{ saved: number }>(async ({ supabase }) => {
    if (!isUuid(projectId)) return fail("Project not found.");
    const parsed = attendanceInputSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    if (parsed.data.work_date > todayIST()) return fail("Attendance cannot be marked for a future date.", { work_date: "Future date" });
    const ids = parsed.data.rows.map((r) => r.assignment_id);
    const { data: own } = await supabase.from("manpower_assignments").select("id").eq("project_id", projectId).in("id", ids);
    if ((own ?? []).length !== new Set(ids).size) return fail("Some of these people are not assigned to this project.");
    const rows = parsed.data.rows.map((r) => ({ assignment_id: r.assignment_id, work_date: parsed.data.work_date, status: r.status, check_in: r.status === "absent" ? null : r.check_in, check_out: r.status === "absent" ? null : r.check_out, notes: r.notes }));
    const { error } = await supabase.from("manpower_attendance").upsert(rows, { onConflict: "assignment_id,work_date" });
    if (error) return fail(dbMessage(error));
    refresh(paths(projectId));
    return { ok: true, data: { saved: rows.length } };
  });
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
export async function recordManpowerPayment(assignmentId: string, values: ManpowerPaymentInput): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    const parsed = manpowerPaymentSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    const cur = await loadAssignment(supabase, assignmentId);
    if (!cur) return fail("Assignment not found.");
    if (parsed.data.paid_on > todayIST()) return fail("The payment date cannot be in the future.", { paid_on: "Future date" });
    const { error } = await supabase.from("manpower_payments").insert({ assignment_id: assignmentId, ...parsed.data });
    if (error) return fail(dbMessage(error));
    refresh(paths(cur.project_id, cur.person_id));
    return { ok: true };
  });
}

export async function voidManpowerPayment(paymentId: string, reason: string): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(paymentId)) return fail("Payment not found.");
    if (reason.trim().length < 3) return fail("Give a reason for voiding this payment.", { reason: "A reason is required" });
    const { data, error } = await supabase.from("manpower_payments").update({ voided_at: new Date().toISOString(), voided_reason: reason.trim() }).eq("id", paymentId).is("voided_at", null).select("assignment_id").maybeSingle();
    if (error) return fail(dbMessage(error));
    if (!data) return fail("This payment was not found or is already void.");
    const a = await loadAssignment(supabase, data.assignment_id as string);
    refresh(paths(a?.project_id, a?.person_id));
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Project plan
// ---------------------------------------------------------------------------
export async function saveManpowerPlan(projectId: string, v: { required: string; budget: string }): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(projectId)) return fail("Project not found.");
    const required = Number(v.required || "0"), budget = Number((v.budget || "0").replace(/[,\s₹]/g, ""));
    if (!Number.isInteger(required) || required < 0 || required > 100000) return fail("Enter how many people are required (a whole number).", { required: "Whole number, 0 or more" });
    if (!Number.isFinite(budget) || budget < 0 || budget > 1e12) return fail("Enter a valid manpower budget.", { budget: "Invalid amount" });
    const { data, error } = await supabase.from("projects").update({ manpower_required: required, manpower_budget: budget }).eq("id", projectId).select("id").maybeSingle();
    if (error) return fail(dbMessage(error));
    if (!data) return fail("You do not have permission to change the manpower plan.");
    refresh(paths(projectId));
    return { ok: true };
  });
}

/** Every person matching the filters (up to 100), so "select all matching" can choose across pages. */
export async function listManpowerIds(filters: PeopleFilters): Promise<ActionResult<{ ids: string[]; total: number }>> {
  return authorized<{ ids: string[]; total: number }>(async ({ supabase }) => {
    const { rows, total } = await listPeople(supabase, { ...filters, page: 1, pageSize: 100, light: true });
    return { ok: true, data: { ids: rows.map((r) => r.id), total } };
  });
}

// ---------------------------------------------------------------------------
// Verification, active status, admin notes (managers only: the database refuses anyone else)
// ---------------------------------------------------------------------------
export async function setVerification(id: string, status: "pending" | "approved" | "rejected"): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id) || !["pending", "approved", "rejected"].includes(status)) return fail("Invalid request.");
    const { data, error } = await supabase.from("manpower_people").update({ verification_status: status }).eq("id", id).select("id").maybeSingle();
    if (error) return fail(dbMessage(error));
    if (!data) return fail("Person not found, or you do not have permission to change their status.");
    refresh(paths(undefined, id));
    return { ok: true };
  });
}

export async function setPersonActive(id: string, active: boolean): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id)) return fail("Invalid request.");
    if (!active) {
      const { count } = await supabase.from("manpower_assignments").select("id", { count: "exact", head: true }).eq("person_id", id).in("status", ["pending", "confirmed"]);
      if (count) return fail("This person is still on active project assignments. Remove or replace them first.");
    }
    const { data, error } = await supabase.from("manpower_people").update({ is_active: !!active }).eq("id", id).select("id").maybeSingle();
    if (error) return fail(dbMessage(error));
    if (!data) return fail("Person not found, or you do not have permission to change their status.");
    refresh(paths(undefined, id));
    return { ok: true };
  });
}

export async function saveAdminNotes(id: string, notes: string): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id)) return fail("Invalid request.");
    if (notes.length > 3000) return fail("Admin notes are limited to 3000 characters.", { notes: "Too long" });
    const { data, error } = await supabase.from("manpower_people").update({ notes: notes.trim() }).eq("id", id).select("id").maybeSingle();
    if (error) return fail(dbMessage(error));
    if (!data) return fail("Person not found, or you do not have permission to edit admin notes.");
    refresh(paths(undefined, id));
    return { ok: true };
  });
}
