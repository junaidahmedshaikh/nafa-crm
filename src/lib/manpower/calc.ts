/** Pure manpower rules: what a day of attendance is worth, what is payable, and how payment status reads. No I/O. */

export const CATEGORIES = ["hostess", "volunteer", "promoter", "brand_ambassador", "event_coordinator", "supervisor", "registration_staff", "event_crew", "production_crew", "backstage_crew", "hospitality_staff", "usher", "model", "freelancer", "other"] as const;
export type ManpowerCategory = (typeof CATEGORIES)[number];
export const CATEGORY_LABELS: Record<ManpowerCategory, string> = {
  hostess: "Hostess", volunteer: "Volunteer", promoter: "Brand Promoter", brand_ambassador: "Brand Ambassador", event_coordinator: "Event Coordinator", supervisor: "Event Supervisor",
  registration_staff: "Registration Staff", event_crew: "Event Crew", production_crew: "Production Crew", backstage_crew: "Backstage Crew", hospitality_staff: "Hospitality Staff",
  usher: "Usher", model: "Model", freelancer: "Freelancer", other: "Other",
};

/** Everything a person works as. `categories` is the full list; `category` is its first entry (kept for older code). */
export const categoryList = (p: { category: ManpowerCategory; categories?: string[] | null }): ManpowerCategory[] =>
  (p.categories?.length ? p.categories : [p.category]) as ManpowerCategory[];
export const categoryNames = (p: { category: ManpowerCategory; categories?: string[] | null }) => categoryList(p).map((c) => CATEGORY_LABELS[c] ?? c).join(", ");

export const AVAILABILITY = ["available", "limited", "unavailable"] as const;
export type Availability = (typeof AVAILABILITY)[number];
export const AVAILABILITY_LABELS: Record<Availability, string> = { available: "Available", limited: "Limited availability", unavailable: "Unavailable" };

export const ASSIGNMENT_STATUSES = ["pending", "confirmed", "declined", "replaced", "removed"] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];
export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = { pending: "Pending", confirmed: "Confirmed", declined: "Declined", replaced: "Replaced", removed: "Removed" };
/** Counted as people on the project. Declined / replaced / removed rows stay as history only. */
export const ACTIVE_STATUSES: readonly AssignmentStatus[] = ["pending", "confirmed"];

export const ATTENDANCE = ["present", "absent", "late", "half_day"] as const;
export type AttendanceStatus = (typeof ATTENDANCE)[number];
export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = { present: "Present", absent: "Absent", late: "Late", half_day: "Half day" };
/** Share of the daily rate earned for the day. Late counts as a full day (people are paid for the shift they worked). */
export const DAY_FACTOR: Record<AttendanceStatus, number> = { present: 1, late: 1, half_day: 0.5, absent: 0 };
/** In attendance counts ("present today"): anyone who turned up. */
export const TURNED_UP = new Set<AttendanceStatus>(["present", "late", "half_day"]);

const r2 = (n: number) => Math.round(n * 100) / 100;

export function daysBetween(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`), b = Date.parse(`${end}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) || b < a ? 0 : Math.round((b - a) / 86_400_000) + 1;
}

/** Every date from start to end inclusive, as YYYY-MM-DD. */
export function eachDate(start: string, end: string): string[] {
  const out: string[] = [];
  const n = daysBetween(start, end);
  const t0 = Date.parse(`${start}T00:00:00Z`);
  for (let i = 0; i < n; i++) out.push(new Date(t0 + i * 86_400_000).toISOString().slice(0, 10));
  return out;
}

export type AttendanceRow = { status: AttendanceStatus };
export type PaymentLike = { kind: "advance" | "payment"; amount: number | string; voided_at?: string | null };

/** Days earned (present = 1, late = 1, half day = 0.5, absent = 0). */
export const daysEarned = (rows: AttendanceRow[]) => rows.reduce((a, r) => a + DAY_FACTOR[r.status], 0);

/** Payable = daily rate x days earned, from recorded attendance only. */
export const payable = (dailyRate: number | string, rows: AttendanceRow[]) => r2(Number(dailyRate) * daysEarned(rows));

export function paidTotals(payments: PaymentLike[]) {
  const live = payments.filter((p) => !p.voided_at);
  const advance = r2(live.filter((p) => p.kind === "advance").reduce((a, p) => a + Number(p.amount), 0));
  const other = r2(live.filter((p) => p.kind === "payment").reduce((a, p) => a + Number(p.amount), 0));
  return { advance, payments: other, paid: r2(advance + other) };
}

export type PayStatus = "pending" | "partial" | "paid";
export const PAY_STATUS_LABELS: Record<PayStatus, string> = { pending: "Pending", partial: "Partially paid", paid: "Paid" };

/** Balance can be negative when an advance was larger than what has been earned so far (shown as an advance held). */
export function paymentPosition(payableAmount: number, paid: number) {
  const balance = r2(payableAmount - paid);
  const status: PayStatus = paid <= 0 ? "pending" : payableAmount > 0 && balance <= 0 ? "paid" : "partial";
  return { payable: payableAmount, paid, balance, status };
}

export type AssignmentLike = { id: string; status: AssignmentStatus; daily_rate: number | string; start_date: string; end_date: string };

export type ProjectManpowerSummary = {
  required: number; assigned: number; confirmed: number; pending: number; presentToday: number; absentToday: number; replacementRequired: number;
  budget: number; expenses: number; paid: number; pendingPayments: number; advances: number;
};

/**
 * Project dashboard numbers. `expenses` is what has been EARNED (rate x recorded attendance), including people replaced or
 * removed who worked days before leaving; `pendingPayments` is earned minus paid, never below zero per person.
 */
export function summarizeProject(input: {
  required: number | string; budget: number | string; today: string;
  assignments: AssignmentLike[]; attendance: { assignment_id: string; work_date: string; status: AttendanceStatus }[]; payments: (PaymentLike & { assignment_id: string })[];
}): ProjectManpowerSummary {
  const active = input.assignments.filter((a) => ACTIVE_STATUSES.includes(a.status));
  const byA = new Map<string, AttendanceRow[]>();
  for (const r of input.attendance) byA.set(r.assignment_id, [...(byA.get(r.assignment_id) ?? []), r]);
  const todayRow = new Map(input.attendance.filter((r) => r.work_date === input.today).map((r) => [r.assignment_id, r.status]));

  let expenses = 0, pendingPayments = 0, paid = 0, advances = 0;
  for (const a of input.assignments) {
    const earned = payable(a.daily_rate, byA.get(a.id) ?? []);
    const pay = paidTotals(input.payments.filter((p) => p.assignment_id === a.id));
    expenses += earned; paid += pay.paid; advances += pay.advance;
    pendingPayments += Math.max(0, earned - pay.paid);
  }
  const todayStatuses = active.map((a) => todayRow.get(a.id));
  const absentToday = todayStatuses.filter((s) => s === "absent").length;
  // Needs a replacement: someone who declined and has not been replaced, or who is absent today.
  const declinedOpen = input.assignments.filter((a) => a.status === "declined").length;
  return {
    required: Number(input.required) || 0, assigned: active.length, confirmed: active.filter((a) => a.status === "confirmed").length, pending: active.filter((a) => a.status === "pending").length,
    presentToday: todayStatuses.filter((s) => s && TURNED_UP.has(s)).length, absentToday, replacementRequired: declinedOpen + absentToday,
    budget: Number(input.budget) || 0, expenses: r2(expenses), paid: r2(paid), advances: r2(advances), pendingPayments: r2(pendingPayments),
  };
}

/** "10:00:00" -> "10 AM", "19:30" -> "7:30 PM". */
export function timeLabel(t: string | null | undefined): string {
  if (!t) return "";
  const m = /^(\d{1,2}):(\d{2})/.exec(t);
  if (!m) return "";
  const h = Number(m[1]), min = m[2];
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${min === "00" ? "" : ":" + min} ${h < 12 ? "AM" : "PM"}`;
}
export const shiftLabel = (s: string | null, e: string | null) => (s && e ? `${timeLabel(s)}–${timeLabel(e)}` : s ? `From ${timeLabel(s)}` : "—");
export const normalizeMobile = (v: string) => v.replace(/[^\d]/g, "").replace(/^(91|0)(?=\d{10}$)/, "");

/** Age in whole years on `today` from a date of birth (YYYY-MM-DD); null when unknown or not plausible. */
export function ageFrom(dob: string | null | undefined, today: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob ?? ""), t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!m || !t) return null;
  let age = Number(t[1]) - Number(m[1]);
  if (Number(t[2]) < Number(m[2]) || (Number(t[2]) === Number(m[2]) && Number(t[3]) < Number(m[3]))) age -= 1;
  return age >= 14 && age <= 90 ? age : null;
}

/** Height is stored in centimetres but entered and shown in feet and inches. */
export const CM_PER_INCH = 2.54;
export const heightToCm = (feet: number, inches: number) => Math.round((feet * 12 + inches) * CM_PER_INCH);
export function heightParts(cm: number | null | undefined): { feet: number; inches: number } | null {
  if (!cm || cm <= 0) return null;
  const total = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(total / 12), inches: total % 12 };
}
/** 168 cm -> 5'6" (empty string when unknown). */
export function formatHeight(cm: number | null | undefined): string {
  const h = heightParts(cm);
  return h ? `${h.feet}'${h.inches}"` : "";
}


export const VERIFICATION = ["pending", "approved", "rejected"] as const;
export type Verification = (typeof VERIFICATION)[number];
export const VERIFICATION_LABELS: Record<Verification, string> = { pending: "Pending verification", approved: "Approved", rejected: "Rejected" };

export const WORK_MODES = ["full_time", "part_time", "freelance", "weekends"] as const;
export type WorkMode = (typeof WORK_MODES)[number];
export const WORK_MODE_LABELS: Record<WorkMode, string> = { full_time: "Full-time", part_time: "Part-time", freelance: "Freelance", weekends: "Weekends only" };

export const yesNo = (v: boolean | null | undefined) => (v === true ? "Yes" : v === false ? "No" : "");
