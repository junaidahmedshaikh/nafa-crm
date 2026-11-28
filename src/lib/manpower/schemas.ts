import { z } from "zod";
import { reqText } from "@/lib/validation/common";
import { AVAILABILITY, ATTENDANCE, CATEGORIES, ageFrom, normalizeMobile } from "./calc";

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

export const personSchema = z.object({
  full_name: reqText("Name", 120),
  mobile: z.string().trim().transform((v, ctx) => {
    const d = normalizeMobile(v);
    if (!/^\d{10}$/.test(d)) { ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile number" }); return z.NEVER; }
    return d;
  }),
  alt_mobile: z.string().trim().optional().transform((v) => (v ? normalizeMobile(v) : "")),
  email: z.string().trim().max(254).optional().transform((v) => (v ? v.toLowerCase() : "")).refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
  category: z.enum(CATEGORIES),
  gender: z.enum(["", "female", "male", "other"]).default(""),
  city: z.string().trim().max(100).default(""),
  languages: z.string().trim().max(200).default("").transform((v) => v.split(/[,;/]/).map((x) => x.trim()).filter(Boolean).slice(0, 10)),
  experience_years: z.string().trim().transform((v, ctx) => {
    const n = Number((v || "0").replace(/,/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 60) { ctx.addIssue({ code: "custom", message: "Enter years of experience (0–60)" }); return z.NEVER; }
    return n;
  }),
  default_daily_rate: money("daily rate"),
  availability: z.enum(AVAILABILITY).default("available"),
  date_of_birth: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
    const age = ok ? ageFrom(v, new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)) : null;
    if (!ok || age === null) { ctx.addIssue({ code: "custom", message: "Enter a valid date of birth (age 14–90)" }); return z.NEVER; }
    return v;
  }),
  height_cm: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const n = Number(v.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(n) || n < 100 || n > 250) { ctx.addIssue({ code: "custom", message: "Enter the height in cm (100–250)" }); return z.NEVER; }
    return Math.round(n);
  }),
  education: z.string().trim().max(300, "Keep this under 300 characters").default(""),
  skills: z.string().trim().max(600, "Keep this under 600 characters").default(""),
  description: z.string().trim().max(3000, "Keep this under 3000 characters").default(""),
  work_experience: z.string().trim().max(6000, "Keep this under 6000 characters").default(""),
  additional_info: z.string().trim().max(3000, "Keep this under 3000 characters").default(""),
  photo_action: z.enum(["keep", "set", "remove"]).default("keep"),
  photo_data_uri: z.string().optional(),
  photo_thumb_uri: z.string().optional(),
});
export type PersonInput = z.input<typeof personSchema>;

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
