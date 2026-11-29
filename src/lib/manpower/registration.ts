import { z } from "zod";
import { CATEGORIES, WORK_MODES, ageFrom, heightToCm, normalizeMobile } from "./calc";

/**
 * The public "Join the NAFA Events Team" form. Validated again on the server: nothing the browser says is trusted.
 * Everything is plain strings/arrays (it arrives as JSON); the result maps straight onto manpower_people.
 */
export const REG_LIMITS = {
  minAge: 16, maxAge: 70, maxResumeBytes: 2 * 1024 * 1024, maxIdBytes: 2 * 1024 * 1024,
  /** Seconds a person must spend on the form: faster than this is a script. */
  minFillSeconds: 8,
  perIpPerHour: 4,
} as const;

const text = (label: string, max: number, required = false) =>
  required ? z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`) : z.string().trim().max(max, `${label} is too long`).default("");

const yn = z.enum(["yes", "no"], { error: "Please choose Yes or No" }).transform((v) => v === "yes");

export const registrationSchema = z.object({
  full_name: text("Full name", 120, true),
  date_of_birth: z.string().trim().min(1, "Date of birth is required").superRefine((v, ctx) => {
    const age = /^\d{4}-\d{2}-\d{2}$/.test(v) ? ageFrom(v, new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)) : null;
    if (age === null || age < REG_LIMITS.minAge || age > REG_LIMITS.maxAge) ctx.addIssue({ code: "custom", message: `You must be between ${REG_LIMITS.minAge} and ${REG_LIMITS.maxAge} years old to register` });
  }),
  gender: z.enum(["female", "male", "other"], { error: "Please choose a gender" }),
  mobile: z.string().trim().transform((v, ctx) => {
    const d = normalizeMobile(v);
    if (!/^[6-9]\d{9}$/.test(d)) { ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit Indian mobile number" }); return z.NEVER; }
    return d;
  }),
  whatsapp: z.string().trim().default("").transform((v, ctx) => {
    if (!v) return "";
    const d = normalizeMobile(v);
    if (!/^[6-9]\d{9}$/.test(d)) { ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit WhatsApp number" }); return z.NEVER; }
    return d;
  }),
  // Optional: blank is fine, but anything entered must be a real address.
  email: z.string().trim().max(254).default("").transform((v) => v.toLowerCase()).refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
  area: text("Area", 120),
  city: text("City", 100, true),
  address: text("Address", 500),

  categories: z.array(z.enum(CATEGORIES)).min(1, "Choose at least one work category").max(CATEGORIES.length),
  height_ft: z.string().trim().default(""),
  height_in: z.string().trim().default(""),
  weight_kg: z.string().trim().default(""),
  languages: text("Languages", 200, true),
  education: text("Educational qualification", 300),
  experience_years: z.string().trim().default("0"),

  work_experience: text("Work experience", 6000),

  preferred_work: text("Preferred work categories", 400),
  preferred_locations: text("Preferred working locations", 400),
  avail_corporate: yn, avail_weddings: yn, avail_brand_activation: yn, avail_mall: yn, avail_outdoor: yn,
  work_mode: z.enum(WORK_MODES, { error: "Please choose your availability" }),
  willing_to_travel: yn,

  consent: z.literal(true, { error: "You must agree to continue" }),
}).superRefine((v, ctx) => {
  const ft = v.height_ft, inch = v.height_in;
  if (ft || inch) {
    const f = Number(ft || "0"), i = Number(inch || "0");
    const cm = Number.isInteger(f) && Number.isInteger(i) && f >= 3 && f <= 8 && i >= 0 && i < 12 ? heightToCm(f, i) : 0;
    if (cm < 100 || cm > 250) ctx.addIssue({ code: "custom", path: ["height_ft"], message: "Enter a height from 3'4\" to 8'2\"" });
  }
  if (v.weight_kg && !(Number(v.weight_kg) >= 25 && Number(v.weight_kg) <= 250)) ctx.addIssue({ code: "custom", path: ["weight_kg"], message: "Enter your weight in kg (25–250)" });
  const exp = Number(v.experience_years || "0");
  if (!Number.isFinite(exp) || exp < 0 || exp > 60) ctx.addIssue({ code: "custom", path: ["experience_years"], message: "Enter years of experience (0–60)" });
});
export type RegistrationInput = z.input<typeof registrationSchema>;
export type Registration = z.output<typeof registrationSchema>;

const title = (s: string) => s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());

/** The manpower_people row for a verified submission. New registrations always start as "pending", never approved. */
export function registrationToRow(v: Registration, now: string) {
  const ft = Number(v.height_ft || "0"), inch = Number(v.height_in || "0");
  return {
    full_name: v.full_name, mobile: v.mobile, whatsapp: v.whatsapp, email: v.email, gender: v.gender, date_of_birth: v.date_of_birth,
    area: v.area, city: title(v.city), address: v.address, categories: [...new Set(v.categories)], category: v.categories[0],
    height_cm: v.height_ft || v.height_in ? heightToCm(ft, inch) : null,
    weight_kg: v.weight_kg ? Number(v.weight_kg) : null,
    languages: v.languages.split(/[,;/]/).map((x) => title(x.trim())).filter(Boolean).slice(0, 10),
    education: v.education, experience_years: Number(v.experience_years || "0"),
    work_experience: v.work_experience,
    preferred_work: v.preferred_work, preferred_locations: v.preferred_locations,
    avail_corporate: v.avail_corporate, avail_weddings: v.avail_weddings, avail_brand_activation: v.avail_brand_activation, avail_mall: v.avail_mall, avail_outdoor: v.avail_outdoor,
    work_mode: v.work_mode, willing_to_travel: v.willing_to_travel,
    source: "registration", verification_status: "pending", is_active: true, availability: "available", registered_at: now, consent_at: now,
  };
}

// ---------------------------------------------------------------------------
// Uploaded files: checked by content, not by the name the browser gives them
// ---------------------------------------------------------------------------
export type UploadKind = "resume" | "id_proof";
const SIGNATURES: { type: string; ext: string; starts: number[] }[] = [
  { type: "application/pdf", ext: "pdf", starts: [0x25, 0x50, 0x44, 0x46] },
  { type: "image/jpeg", ext: "jpg", starts: [0xff, 0xd8, 0xff] },
  { type: "image/png", ext: "png", starts: [0x89, 0x50, 0x4e, 0x47] },
];

/** Returns the detected type, or an error message. Résumés and ID proofs may each be a PDF, JPG or PNG. */
export function checkUpload(bytes: Uint8Array, kind: UploadKind): { ok: true; type: string; ext: string } | { ok: false; error: string } {
  const max = kind === "resume" ? REG_LIMITS.maxResumeBytes : REG_LIMITS.maxIdBytes;
  if (bytes.length === 0) return { ok: false, error: "That file is empty." };
  if (bytes.length > max) return { ok: false, error: `The ${kind === "resume" ? "résumé" : "ID proof"} must be under ${Math.round(max / 1048576)} MB.` };
  const sig = SIGNATURES.find((s) => s.starts.every((b, i) => bytes[i] === b));
  if (!sig) return { ok: false, error: `The ${kind === "resume" ? "résumé" : "ID proof"} must be a PDF, JPG or PNG file.` };
  return { ok: true, type: sig.type, ext: sig.ext };
}
