import { z } from "zod";
import { reqText } from "@/lib/validation/common";
import { AVAILABILITY, ATTENDANCE, CATEGORIES, WORK_MODES, ageFrom, heightToCm, normalizeMobile } from "./calc";

const money = (label: string) =>
  z.string().trim().transform((v, ctx) => {
    const c = (v || "0").replace(/[,\s₹]/g, "");
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(c)) { ctx.addIssue({ code: "custom", message: `Enter a valid ${label}` }); return z.NEVER; }
    return Number(c);
  });
const date = (label: string) =>
  z.string().trim().min(1, `${label} is required`).refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), "Enter a valid date");
const time = z.string().trim().optional().transform((v, ctx) => {
  if (!v) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) { ctx.addIssue({ code: "custom", message: "Enter a valid time" }); return z.NEVER; }
  return v;
});

/** "" (not answered) / "yes" / "no" from a select, stored as null / true / false. */
const triState = z.enum(["", "yes", "no"]).optional().transform((v) => (v === "yes" ? true : v === "no" ? false : null));

const personBase = z.object({
  full_name: reqText("Name", 120),
  mobile: z.string().trim().transform((v, ctx) => {
    const d = normalizeMobile(v);
    if (!/^\d{10}$/.test(d)) { ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile number" }); return z.NEVER; }
    return d;
  }),
  alt_mobile: z.string().trim().optional().transform((v) => (v ? normalizeMobile(v) : "")),
  email: z.string().trim().max(254).optional().transform((v) => (v ? v.toLowerCase() : "")).refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
  category: z.enum(CATEGORIES).optional(),
  categories: z.array(z.enum(CATEGORIES)).max(15).optional(),
  gender: z.enum(["", "female", "male", "other"]).default(""),
  city: z.string().trim().max(100).default(""),
  languages: z.string().trim().max(200).default("").transform((v) => v.split(/[,;/]/).map((x) => x.trim()).filter(Boolean).slice(0, 10)),
  experience_years: z.string().trim().transform((v, ctx) => {
    const n = Number((v || "0").replace(/,/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 60) { ctx.addIssue({ code: "custom", message: "Enter years of experience (0–60)" }); return z.NEVER; }
    return n;
  }),
  // Not shown in the app any more. Optional so saving a profile never overwrites a value already stored.
  default_daily_rate: z.string().trim().optional().transform((v) => (v ? Number(v.replace(/[,\s₹]/g, "")) || 0 : undefined)),
  availability: z.enum(AVAILABILITY).default("available"),
  date_of_birth: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
    const age = ok ? ageFrom(v, new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)) : null;
    if (!ok || age === null) { ctx.addIssue({ code: "custom", message: "Enter a valid date of birth (age 14–90)" }); return z.NEVER; }
    return v;
  }),
  height_ft: z.string().trim().optional(),
  height_in: z.string().trim().optional(),
  education: z.string().trim().max(300, "Keep this under 300 characters").default(""),
  skills: z.string().trim().max(600, "Keep this under 600 characters").default(""),
  description: z.string().trim().max(3000, "Keep this under 3000 characters").default(""),
  work_experience: z.string().trim().max(6000, "Keep this under 6000 characters").default(""),
  additional_info: z.string().trim().max(3000, "Keep this under 3000 characters").default(""),
  whatsapp: z.string().trim().optional().transform((v) => (v ? normalizeMobile(v) : "")),
  area: z.string().trim().max(120).default(""),
  address: z.string().trim().max(500).default(""),
  weight_kg: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 25 || n > 250) { ctx.addIssue({ code: "custom", message: "Enter the weight in kg (25–250)" }); return z.NEVER; }
    return n;
  }),
  occupation: z.string().trim().max(150).default(""),
  previous_agency: z.string().trim().max(200).default(""),
  preferred_work: z.string().trim().max(400).default(""),
  preferred_locations: z.string().trim().max(400).default(""),
  avail_corporate: triState, avail_weddings: triState, avail_brand_activation: triState, avail_mall: triState, avail_outdoor: triState, willing_to_travel: triState,
  expected_daily_salary: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const c = v.replace(/[,\s₹]/g, "");
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(c)) { ctx.addIssue({ code: "custom", message: "Enter an amount in rupees" }); return z.NEVER; }
    return Number(c);
  }),
  work_mode: z.enum(["", ...WORK_MODES]).optional().transform((v) => (v ? v : null)),
  gallery_add: z.array(z.string()).max(8).optional(),
  gallery_remove: z.array(z.string().uuid()).max(50).optional(),
  photo_action: z.enum(["keep", "set", "remove"]).default("keep"),
  photo_data_uri: z.string().optional(),
  photo_thumb_uri: z.string().optional(),
});
/** Height arrives as feet + inches and leaves as height_cm (null when left blank). */
export const personSchema = personBase.transform(({ height_ft, height_in, category: single, categories: many, ...rest }, ctx) => {
  // One person, one or more work categories. The first is kept as the single "category" older code reads.
  const categories = [...new Set(many?.length ? many : single ? [single] : [])];
  if (!categories.length) { ctx.addIssue({ code: "custom", path: ["categories"], message: "Choose at least one work category" }); return z.NEVER; }
  const withCats = { ...rest, categories, category: categories[0] };
  if (!height_ft && !height_in) return { ...withCats, height_cm: null as number | null };
  const ft = Number(height_ft || "0"), inch = Number(height_in || "0");
  const ok = Number.isFinite(ft) && Number.isFinite(inch) && Number.isInteger(ft) && ft >= 3 && ft <= 8 && inch >= 0 && inch < 12;
  const cm = ok ? heightToCm(ft, inch) : 0;
  if (!ok || cm < 100 || cm > 250) {
    ctx.addIssue({ code: "custom", path: ["height_ft"], message: "Enter a height from 3'4\" to 8'2\" (feet 3–8, inches 0–11)" });
    return z.NEVER;
  }
  return { ...withCats, height_cm: cm };
});
export type PersonInput = z.input<typeof personBase>;

const assignmentFields = {
  role: reqText("Role", 80),
  daily_rate: money("daily rate"),
  start_date: date("Start date"),
  end_date: date("End date"),
  shift_start: time,
  shift_end: time,
  reporting_location: z.string().trim().max(300).default(""),
  reporting_time: time,
  instructions: z.string().trim().max(1000).default(""),
};
const datesOk = (v: { start_date: string; end_date: string; shift_start: string | null; shift_end: string | null }, ctx: z.RefinementCtx) => {
  if (v.end_date < v.start_date) ctx.addIssue({ code: "custom", path: ["end_date"], message: "End date cannot be before the start date" });
  if ((v.shift_start && !v.shift_end) || (!v.shift_start && v.shift_end)) ctx.addIssue({ code: "custom", path: ["shift_end"], message: "Enter both shift start and end, or neither" });
  if (v.shift_start && v.shift_end && v.shift_start === v.shift_end) ctx.addIssue({ code: "custom", path: ["shift_end"], message: "Shift start and end cannot be the same" });
};

export const assignInputSchema = z.object({
  project_id: z.string().uuid(),
  person_ids: z.array(z.string().uuid()).min(1, "Choose at least one person").max(100),
  ...assignmentFields,
  allow_double_booking: z.boolean().default(false),
}).superRefine(datesOk);
export type AssignInput = z.input<typeof assignInputSchema>;

export const assignmentEditSchema = z.object(assignmentFields).superRefine(datesOk);
export type AssignmentEditInput = z.input<typeof assignmentEditSchema>;

export const shiftEditSchema = z.object({ shift_start: time, shift_end: time, reporting_time: time, reporting_location: z.string().trim().max(300).default("") }).superRefine((v, ctx) => {
  if ((v.shift_start && !v.shift_end) || (!v.shift_start && v.shift_end)) ctx.addIssue({ code: "custom", path: ["shift_end"], message: "Enter both shift start and end, or neither" });
  if (v.shift_start && v.shift_end && v.shift_start === v.shift_end) ctx.addIssue({ code: "custom", path: ["shift_end"], message: "Shift start and end cannot be the same" });
});

export const attendanceInputSchema = z.object({
  work_date: date("Date"),
  rows: z.array(z.object({ assignment_id: z.string().uuid(), status: z.enum(ATTENDANCE), check_in: time, check_out: time, notes: z.string().trim().max(300).default("") })).min(1, "Nothing to save").max(500),
});
export type AttendanceInput = z.input<typeof attendanceInputSchema>;

export const PAYMENT_METHODS = ["cash", "upi", "bank_transfer", "cheque", "other"] as const;
export const PAYMENT_METHOD_LABELS: Record<(typeof PAYMENT_METHODS)[number], string> = { cash: "Cash", upi: "UPI", bank_transfer: "Bank transfer", cheque: "Cheque", other: "Other" };
export const manpowerPaymentSchema = z.object({
  kind: z.enum(["advance", "payment"]),
  amount: money("amount").refine((v) => v > 0, "Amount must be more than zero"),
  paid_on: date("Payment date"),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(100).default(""),
  notes: z.string().trim().max(500).default(""),
});
export type ManpowerPaymentInput = z.input<typeof manpowerPaymentSchema>;
