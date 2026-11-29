import { describe, expect, it } from "vitest";
import {
  daysBetween, eachDate, normalizeMobile, paidTotals, payable, paymentPosition, shiftLabel, summarizeProject, timeLabel,
} from "@/lib/manpower/calc";
import { assignInputSchema, attendanceInputSchema, manpowerPaymentSchema, personSchema } from "@/lib/manpower/schemas";
import { renderDeploymentSheetHtml } from "@/lib/manpower/deployment-sheet";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";

describe("pay rules", () => {
  it("pays full days for present and late, half for half-day, nothing for absent", () => {
    expect(payable(700, [{ status: "present" }, { status: "late" }, { status: "half_day" }, { status: "absent" }])).toBe(1750);
    expect(payable("700.50", [])).toBe(0);
  });
  it("totals advances and payments and ignores voided ones", () => {
    expect(paidTotals([
      { kind: "advance", amount: 200 }, { kind: "payment", amount: "300.50" }, { kind: "payment", amount: 999, voided_at: "2026-12-02" },
    ])).toEqual({ advance: 200, payments: 300.5, paid: 500.5 });
  });
  it("reads payment status from what is owed and what is paid", () => {
    expect(paymentPosition(1400, 0).status).toBe("pending");
    expect(paymentPosition(1400, 500).status).toBe("partial");
    expect(paymentPosition(1400, 1400)).toMatchObject({ status: "paid", balance: 0 });
    expect(paymentPosition(0, 500)).toMatchObject({ status: "partial", balance: -500 }); // advance before any work
  });
});

describe("dates and labels", () => {
  it("counts and lists inclusive days", () => {
    expect(daysBetween("2026-12-01", "2026-12-03")).toBe(3);
    expect(daysBetween("2026-12-03", "2026-12-01")).toBe(0);
    expect(eachDate("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("formats shifts the way the sheets show them", () => {
    expect(timeLabel("10:00:00")).toBe("10 AM");
    expect(timeLabel("19:30")).toBe("7:30 PM");
    expect(timeLabel("00:00")).toBe("12 AM");
    expect(shiftLabel("10:00", "19:00")).toBe("10 AM–7 PM");
    expect(shiftLabel(null, null)).toBe("—");
  });
  it("normalises mobile numbers", () => {
    expect(normalizeMobile("+91 98765-43210")).toBe("9876543210");
    expect(normalizeMobile("098765 43210")).toBe("9876543210");
  });
});

describe("project summary", () => {
  const assignments = [
    { id: "a1", status: "confirmed" as const, daily_rate: 700, start_date: "2026-12-01", end_date: "2026-12-02" },
    { id: "a2", status: "pending" as const, daily_rate: 600, start_date: "2026-12-01", end_date: "2026-12-02" },
    { id: "a3", status: "declined" as const, daily_rate: 500, start_date: "2026-12-01", end_date: "2026-12-02" },
    { id: "a4", status: "replaced" as const, daily_rate: 800, start_date: "2026-12-01", end_date: "2026-12-01" },
  ];
  const s = summarizeProject({
    required: 5, budget: 10000, today: "2026-12-02", assignments,
    attendance: [
      { assignment_id: "a1", work_date: "2026-12-01", status: "present" }, { assignment_id: "a1", work_date: "2026-12-02", status: "late" },
      { assignment_id: "a2", work_date: "2026-12-02", status: "absent" }, { assignment_id: "a4", work_date: "2026-12-01", status: "present" },
    ],
    payments: [{ assignment_id: "a1", kind: "advance", amount: 500 }, { assignment_id: "a4", kind: "payment", amount: 800 }],
  });
  it("counts people and today", () => {
    expect(s).toMatchObject({ required: 5, assigned: 2, confirmed: 1, pending: 1, presentToday: 1, absentToday: 1, replacementRequired: 2 }); // one declined + one absent
  });
  it("earns from attendance (including people who were replaced) and tracks what is still unpaid", () => {
    expect(s.expenses).toBe(700 * 2 + 800); // a1 two days + a4 one day
    expect(s).toMatchObject({ paid: 1300, advances: 500, pendingPayments: 900 }); // a1 owes 900; a4 fully paid
  });
});

describe("validation", () => {
  const person = { full_name: "Asha", mobile: "+91 98765 43210", category: "hostess", experience_years: "2", default_daily_rate: "700", languages: "hindi, English" };
  it("accepts a person and cleans the mobile and languages", () => {
    const r = personSchema.safeParse(person);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ mobile: "9876543210", languages: ["hindi", "English"], default_daily_rate: 700 });
  });
  it("rejects a bad mobile or an unknown category", () => {
    expect(personSchema.safeParse({ ...person, mobile: "12345" }).success).toBe(false);
    expect(personSchema.safeParse({ ...person, category: "wizard" }).success).toBe(false);
  });
  const assign = { project_id: A, person_ids: [B], role: "Hostess", daily_rate: "700", start_date: "2026-12-01", end_date: "2026-12-03", shift_start: "10:00", shift_end: "19:00" };
  it("needs people, sensible dates and a complete shift", () => {
    expect(assignInputSchema.safeParse(assign).success).toBe(true);
    expect(assignInputSchema.safeParse({ ...assign, person_ids: [] }).success).toBe(false);
    expect(assignInputSchema.safeParse({ ...assign, end_date: "2026-11-30" }).success).toBe(false);
    expect(assignInputSchema.safeParse({ ...assign, shift_end: "" }).success).toBe(false);
    expect(assignInputSchema.safeParse({ ...assign, daily_rate: "abc" }).success).toBe(false);
  });
  it("validates attendance and payments", () => {
    expect(attendanceInputSchema.safeParse({ work_date: "2026-12-01", rows: [{ assignment_id: A, status: "present", check_in: "09:55", check_out: "" }] }).success).toBe(true);
    expect(attendanceInputSchema.safeParse({ work_date: "2026-12-01", rows: [{ assignment_id: A, status: "sleeping" }] }).success).toBe(false);
    expect(manpowerPaymentSchema.safeParse({ kind: "advance", amount: "500", paid_on: "2026-12-01", method: "upi" }).success).toBe(true);
    expect(manpowerPaymentSchema.safeParse({ kind: "advance", amount: "0", paid_on: "2026-12-01", method: "upi" }).success).toBe(false);
  });
});

describe("deployment sheet", () => {
  it("lists supervisors apart, escapes text, and falls back to the venue", () => {
    const html = renderDeploymentSheetHtml({
      project: { name: "Launch <b>", code: "PRJ-0001", client: "Acme", start_date: "2026-12-01", end_date: "2026-12-03", venue: "Hall 4" },
      company: { name: "NAFA", phone: "1", email: "a@b.c" }, manager: "Meera", generatedOn: "2026-11-30",
      rows: [
        { name: "Asha", code: "MP-0001", mobile: "9876543210", category: "hostess", role: "Hostess", start_date: "2026-12-01", end_date: "2026-12-03", shift_start: "10:00", shift_end: "19:00", reporting_time: "09:30", reporting_location: "", instructions: "Black <script>x</script> outfit" },
        { name: "Ravi", code: "MP-0002", mobile: "9123456780", category: "supervisor", role: "Floor supervisor", start_date: "2026-12-01", end_date: "2026-12-03", shift_start: null, shift_end: null, reporting_time: null, reporting_location: "Gate 2", instructions: "" },
      ],
    });
    expect(html).toContain("DEPLOYMENT SHEET");
    expect(html).toContain("Supervisors");
    expect(html).toContain("10 AM–7 PM");
    expect(html).toContain("Hall 4"); // staff row with no reporting location
    expect(html).toContain("Gate 2");
    expect(html).not.toContain("<script>x");
    expect(html).not.toContain("Launch <b>");
  });
});

import { renderProfileCatalogueHtml } from "@/lib/manpower/profile-catalogue";
import { checkPhotoUri } from "@/lib/manpower/photo";
import { ageFrom, CATEGORIES, CATEGORY_LABELS, formatHeight, heightParts, heightToCm } from "@/lib/manpower/calc";
import type { CatalogueProfile } from "@/lib/manpower/repo";

describe("profile catalogue (client-facing)", () => {
  const base: CatalogueProfile = {
    id: A, code: 12, full_name: "Asha Verma", category: "hostess", city: "Mumbai", languages: ["Hindi", "English"], experience_years: 3, date_of_birth: "2000-06-15", height_cm: 168,
    education: "B.Com", skills: "Emceeing, Brand promotion; Sampling", description: "Warm and confident.\nQuick learner.", work_experience: "Auto Expo 2025 — hostess", additional_info: "", photo_data_uri: null,
  };
  const html = (p: CatalogueProfile[]) => renderProfileCatalogueHtml(p, { name: "NAFA Events & Activations", website: "https://www.nafaevents.in/" }, "2026-12-01");

  it("never prints mobile number or email, even if the record carries them", () => {
    const leaky = { ...base, mobile: "9876543210", alt_mobile: "9123456780", email: "asha@example.com", notes: "internal note" } as unknown as CatalogueProfile;
    const out = html([leaky]);
    expect(out).not.toContain("9876543210");
    expect(out).not.toContain("9123456780");
    expect(out).not.toContain("asha@example.com");
    expect(out).not.toContain("internal note");
    expect(out).not.toMatch(/mobile|e-?mail|phone/i);
  });
  it("shows what is known and leaves out empty fields instead of blank labels", () => {
    const out = html([base]);
    for (const t of ["Asha Verma", "26 years", "Mumbai", "5&#39;6&quot;", "3 years", "Hindi, English", "B.Com", "Emceeing", "Brand promotion", "Sampling", "Professional description", "Work experience", "TALENT PROFILE"]) expect(out).toContain(t);
    expect(out).not.toContain("Additional information"); // empty
    const sparse = html([{ ...base, city: "", height_cm: null, date_of_birth: null, education: "", skills: "", languages: [], experience_years: 0, description: "", work_experience: "" }]);
    const text = sparse.replace(/data:[^"]+/g, ""); // ignore embedded image/font data
    for (const t of ["Location", "Height", "Age", "Education", "Skills", "Languages known", "Experience", "Professional description", "Work experience"]) expect(text).not.toContain(t);
    expect(sparse).toContain("Asha Verma");
  });
  it("starts every profile on its own page and escapes text", () => {
    const out = html([base, { ...base, id: B, full_name: "Ravi <script>x</script>" }]);
    expect(out.match(/<article class="profile">/g)).toHaveLength(2);
    expect(out).toContain(".profile+.profile{break-before:page}");
    expect(out).not.toContain("<script>x");
  });
  it("uses a placeholder without a photo, and refuses an unsafe photo value", () => {
    expect(html([base])).toContain('class="ph"');
    expect(html([{ ...base, photo_data_uri: 'data:image/jpeg;base64,/9j/"><script>x</script>' }])).not.toContain("<script>x");
  });
});

describe("photos and age", () => {
  it("accepts JPEG, PNG and WEBP data URIs only", () => {
    expect(checkPhotoUri("data:image/jpeg;base64,/9j/4AAQ", 1000)).toBeNull();
    expect(checkPhotoUri("data:image/png;base64,iVBORw0KGgoAAAA", 1000)).toBeNull();
    expect(checkPhotoUri("data:image/webp;base64,UklGRhAAAAA=", 1000)).toBeNull();
    expect(checkPhotoUri("data:image/gif;base64,R0lGODlh", 1000)).toMatch(/JPG, JPEG, PNG or WEBP/);
    expect(checkPhotoUri("data:image/png;base64,/9j/4AAQ", 1000)).toMatch(/not a valid/);
    expect(checkPhotoUri("data:image/jpeg;base64,/9j/" + "A".repeat(4000), 1000)).toMatch(/too large/);
  });
  it("computes age on the day, and ignores impossible dates", () => {
    expect(ageFrom("2000-06-15", "2026-06-14")).toBe(25);
    expect(ageFrom("2000-06-15", "2026-06-15")).toBe(26);
    expect(ageFrom("2030-01-01", "2026-06-15")).toBeNull();
    expect(ageFrom(null, "2026-06-15")).toBeNull();
  });
  it("the person form no longer has a notes field and takes the new profile fields", () => {
    const r = personSchema.safeParse({ full_name: "Asha", mobile: "9876543210", category: "hostess", experience_years: "1", default_daily_rate: "0", height_ft: "5", height_in: "7", date_of_birth: "2000-01-01", description: "Hi", work_experience: "Events", additional_info: "Extra", education: "BA", skills: "MC", notes: "old" });
    expect(r.success).toBe(true);
    if (r.success) { expect(r.data).not.toHaveProperty("notes"); expect(r.data).toMatchObject({ height_cm: 170, date_of_birth: "2000-01-01", description: "Hi", work_experience: "Events", additional_info: "Extra" }); }
    expect(personSchema.safeParse({ full_name: "A", mobile: "9876543210", category: "hostess", experience_years: "1", default_daily_rate: "0", height_ft: "2", height_in: "0" }).success).toBe(false);
  });
});

describe("extra photos", () => {
  const jpg = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  const base: CatalogueProfile = {
    id: A, code: 1, full_name: "Asha Verma", category: "hostess", city: "Mumbai", languages: [], experience_years: 0, date_of_birth: null, height_cm: null, education: "", skills: "",
    description: "", work_experience: "", additional_info: "", photo_data_uri: null,
  };
  const html = (g: string[]) => renderProfileCatalogueHtml([{ ...base, gallery: g }], { name: "NAFA", website: "" }, "2026-12-01");
  it("shows the gallery row on the PDF only when there are photos, at most three, and skips unsafe ones", () => {
    expect(html([])).not.toContain('class="gal"');
    expect((html([jpg, jpg, jpg, jpg, jpg]).match(/<div class="gal">/g) ?? []).length).toBe(1);
    expect(html([jpg, jpg, jpg, jpg, jpg]).split('<div class="gal">')[1].split("</div></div>")[0].match(/<img /g)).toHaveLength(3);
    expect(html(['data:image/jpeg;base64,/9j/"><script>x</script>'])).not.toContain("<script>x");
  });
  it("the person form accepts photos to add and ids to remove, but not too many", () => {
    const person = { full_name: "Asha", mobile: "9876543210", category: "hostess", experience_years: "1", default_daily_rate: "0" };
    expect(personSchema.safeParse({ ...person, gallery_add: [jpg, jpg], gallery_remove: [A] }).success).toBe(true);
    expect(personSchema.safeParse({ ...person, gallery_add: Array(9).fill(jpg) }).success).toBe(false);
    expect(personSchema.safeParse({ ...person, gallery_remove: ["not-an-id"] }).success).toBe(false);
  });
});


describe("height in feet", () => {
  it("converts between feet/inches and the stored centimetres", () => {
    expect(heightToCm(5, 6)).toBe(168);
    expect(heightToCm(5, 0)).toBe(152);
    expect(heightParts(168)).toEqual({ feet: 5, inches: 6 });
    expect(heightParts(null)).toBeNull();
    expect(formatHeight(168)).toBe("5'6\"");
    expect(formatHeight(183)).toBe("6'0\"");
    expect(formatHeight(undefined)).toBe("");
    for (const cm of [150, 157, 163, 168, 175, 180, 188]) expect(Math.abs(heightToCm(heightParts(cm)!.feet, heightParts(cm)!.inches) - cm)).toBeLessThanOrEqual(1);
  });
  const person = { full_name: "Asha", mobile: "9876543210", category: "hostess", experience_years: "1", default_daily_rate: "0" };
  it("accepts feet and inches, treats blank as unknown, and rejects impossible heights", () => {
    const ok = personSchema.safeParse({ ...person, height_ft: "5", height_in: "6" });
    expect(ok.success && ok.data.height_cm).toBe(168);
    const blank = personSchema.safeParse({ ...person, height_ft: "", height_in: "" });
    expect(blank.success && blank.data.height_cm).toBeNull();
    const feetOnly = personSchema.safeParse({ ...person, height_ft: "6" });
    expect(feetOnly.success && feetOnly.data.height_cm).toBe(183);
    for (const [ft, inch] of [["2", "0"], ["9", "0"], ["5", "12"], ["5", "-1"], ["five", "6"], ["5.5", "0"]]) expect(personSchema.safeParse({ ...person, height_ft: ft, height_in: inch }).success).toBe(false);
  });
});

describe("volunteer category", () => {
  it("is a valid, labelled category in the person form", () => {
    expect(CATEGORIES).toContain("volunteer");
    expect(CATEGORY_LABELS.volunteer).toBe("Volunteer");
    const r = personSchema.safeParse({ full_name: "Vera", mobile: "9876543210", category: "volunteer", experience_years: "0", default_daily_rate: "0" });
    expect(r.success).toBe(true);
  });
});

describe("daily rate on the person form", () => {
  const base = { full_name: "Asha", mobile: "9876543210", category: "hostess", experience_years: "1" };
  it("is no longer required, and when absent is left out so a stored value is never overwritten", () => {
    const r = personSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.default_daily_rate).toBeUndefined();
  });
});
