import { beforeEach, describe, expect, it, vi } from "vitest";
import { activeHref, NAV_GROUPS } from "@/components/layout/sidebar-nav";
import { CATEGORIES, CATEGORY_LABELS, categoryNames } from "@/lib/manpower/calc";
import { personSchema } from "@/lib/manpower/schemas";
import { checkUpload, registrationSchema, registrationToRow, type RegistrationInput } from "@/lib/manpower/registration";

const JPG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const base: RegistrationInput = {
  full_name: "Asha Verma", date_of_birth: "2000-06-15", gender: "female", mobile: "+91 98765 43210", whatsapp: "", email: "Asha@Example.com", area: "Andheri", city: "mumbai", address: "12 Link Road",
  categories: ["hostess", "usher"], height_ft: "5", height_in: "6", weight_kg: "55", languages: "hindi, english", education: "B.Com", experience_years: "2",
  work_experience: "Auto Expo 2025: hostess for 3 days.\nBrand activation for a beverage brand.",
  preferred_work: "Registration", preferred_locations: "Mumbai", avail_corporate: "yes", avail_weddings: "no", avail_brand_activation: "yes", avail_mall: "yes", avail_outdoor: "no",
  work_mode: "freelance", willing_to_travel: "yes", consent: true,
};

describe("registration validation", () => {
  it("accepts a complete form and maps it to a pending record", () => {
    const r = registrationSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (!r.success) return;
    const row = registrationToRow(r.data, "2026-12-01T10:00:00Z");
    expect(row).toMatchObject({
      mobile: "9876543210", email: "asha@example.com", city: "Mumbai", categories: ["hostess", "usher"], category: "hostess", languages: ["Hindi", "English"], height_cm: 168, weight_kg: 55,
      avail_corporate: true, avail_weddings: false, willing_to_travel: true, work_mode: "freelance",
      source: "registration", verification_status: "pending", is_active: true, consent_at: "2026-12-01T10:00:00Z",
    });
    expect(row.work_experience).toBe("Auto Expo 2025: hostess for 3 days.\nBrand activation for a beverage brand.");
    expect(row).not.toHaveProperty("occupation");
    expect(row).not.toHaveProperty("previous_agency");
    expect(row).not.toHaveProperty("expected_daily_salary");
  });
  it("a new registration can never start as approved, whatever the browser sends", () => {
    const r = registrationSchema.safeParse({ ...base, verification_status: "approved", source: "admin" } as never);
    expect(r.success).toBe(true);
    if (r.success) expect(registrationToRow(r.data, "x")).toMatchObject({ verification_status: "pending", source: "registration" });
  });
  it("requires consent, a valid mobile and email, and the required fields", () => {
    const bad = (patch: Partial<RegistrationInput>) => registrationSchema.safeParse({ ...base, ...patch });
    expect(bad({ consent: false as never }).success).toBe(false);
    expect(bad({ mobile: "12345" }).success).toBe(false);
    expect(bad({ mobile: "5876543210" }).success).toBe(false); // Indian mobiles start 6-9
    expect(bad({ email: "nope" }).success).toBe(false); // optional, but if given it must be valid
    expect(bad({ full_name: "" }).success).toBe(false);
    expect(bad({ city: "" }).success).toBe(false);
    expect(bad({ languages: "" }).success).toBe(false);
    expect(bad({ categories: ["wizard"] as never }).success).toBe(false);
    expect(bad({ categories: [] }).success).toBe(false); // at least one work category
    expect(bad({ avail_mall: "" as never }).success).toBe(false);
    expect(bad({ work_mode: "" as never }).success).toBe(false);
  });
  it("rejects under-age, implausible age, and bad height / weight / salary", () => {
    const bad = (patch: Partial<RegistrationInput>) => registrationSchema.safeParse({ ...base, ...patch });
    expect(bad({ date_of_birth: "2020-01-01" }).success).toBe(false);
    expect(bad({ date_of_birth: "1900-01-01" }).success).toBe(false);
    expect(bad({ date_of_birth: "2999-01-01" }).success).toBe(false);
    expect(bad({ height_ft: "2", height_in: "0" }).success).toBe(false);
    expect(bad({ height_ft: "", height_in: "" }).success).toBe(true); // optional
  });
  it("email and address are optional, but a given email must be real; the text fields have sensible limits", () => {
    const ok = registrationSchema.safeParse({ ...base, email: "", address: "" });
    expect(ok.success).toBe(true);
    if (ok.success) expect(registrationToRow(ok.data, "x")).toMatchObject({ email: "", address: "" });
    expect(registrationSchema.safeParse({ ...base, email: "Asha@Example.com" }).success).toBe(true);
    expect(registrationSchema.safeParse({ ...base, work_experience: "x".repeat(6001) }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...base, address: "a".repeat(501) }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...base, work_experience: "" }).success).toBe(true);
  });
  it("work experience is a single free-text field", () => {
    const r = registrationSchema.safeParse({ ...base, work_experience: "  Launch event hostess  " });
    expect(r.success && registrationToRow(r.data, "x").work_experience).toBe("Launch event hostess");
  });
});

describe("uploaded files are checked by content", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0]);
  it("accepts PDF, JPG or PNG for the résumé and the ID proof, and refuses scripts and renamed junk", () => {
    for (const kind of ["resume", "id_proof"] as const) {
      expect(checkUpload(bytes(0x25, 0x50, 0x44, 0x46), kind)).toMatchObject({ ok: true, type: "application/pdf" });
      expect(checkUpload(bytes(0xff, 0xd8, 0xff), kind)).toMatchObject({ ok: true, ext: "jpg" });
      expect(checkUpload(bytes(0x89, 0x50, 0x4e, 0x47), kind)).toMatchObject({ ok: true, ext: "png" });
      expect(checkUpload(new TextEncoder().encode("<script>alert(1)</script>"), kind)).toMatchObject({ ok: false });
      expect(checkUpload(new Uint8Array(0), kind)).toMatchObject({ ok: false });
    }
  });
  it("limits file size to 2 MB", () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 10); big.set([0x25, 0x50, 0x44, 0x46]);
    expect(checkUpload(big, "resume")).toMatchObject({ ok: false, error: expect.stringMatching(/under 2 MB/) });
    expect(checkUpload(big, "id_proof")).toMatchObject({ ok: false });
  });
});

describe("sidebar: one Manpower Management module", () => {
  const hrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
  it("is a single entry: categories and verification are filters, not menu items", () => {
    const groups = NAV_GROUPS.filter((g) => /manpower/i.test(g.label) || g.items.some((i) => /manpower/i.test(i.href)));
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe("Manpower Management");
    expect(groups[0].items.map((i) => i.href)).toEqual(["/manpower"]);
    expect(hrefs.some((h) => h.includes("?"))).toBe(false);
    for (const label of ["Hostesses", "Volunteers", "Promoters", "Event Crew", "Supervisors", "Pending Verification", "Approved Profiles"]) expect(NAV_GROUPS.flatMap((g) => g.items).some((i) => i.label === label)).toBe(false);
  });
  it("stays highlighted on the list and on a person's profile", () => {
    expect(activeHref("/manpower", hrefs)).toBe("/manpower");
    expect(activeHref("/manpower/abc", hrefs)).toBe("/manpower");
  });
});

// ---------------------------------------------------------------------------
// The public endpoint, end to end, against a stand-in database
// ---------------------------------------------------------------------------
type Call = { table: string; row: unknown };
const state = { inserts: [] as Call[], uploads: [] as string[], removed: [] as string[], deleted: [] as string[], limited: false, dup: false, storageFail: false };

vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => !state.limited }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: (row: unknown) => {
        state.inserts.push({ table, row });
        const result = table === "manpower_people" ? (state.dup ? { data: null, error: { code: "23505", message: "duplicate key" } } : { data: { id: "p-1", code: 12 }, error: null }) : { error: null };
        return { select: () => ({ single: async () => result }), then: (res: (v: unknown) => unknown) => Promise.resolve(result).then(res) };
      },
      delete: () => ({ eq: async (_c: string, v: string) => { state.deleted.push(`${table}:${v}`); return { error: null }; } }),
    }),
    storage: { from: () => ({ upload: async (path: string) => (state.storageFail ? { error: { message: "boom" } } : (state.uploads.push(path), { error: null })), remove: async (p: string[]) => { state.removed.push(...p); return {}; } }) },
  }),
}));

async function post(payload: Record<string, unknown>, files: Record<string, Uint8Array> = {}, headers: Record<string, string> = {}) {
  const { POST } = await import("@/app/api/manpower-registration/route");
  const form = new FormData();
  form.set("data", JSON.stringify({ ...base, photo_full: JPG, photo_thumb: JPG, started_at: Date.now() - 60_000, ...payload }));
  for (const [k, v] of Object.entries(files)) form.set(k, new File([v as BlobPart], `${k}.bin`));
  const res = await POST(new Request("http://localhost/api/manpower-registration", { method: "POST", body: form, headers }));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3]);

describe("public registration endpoint", () => {
  beforeEach(() => { state.inserts = []; state.uploads = []; state.removed = []; state.deleted = []; state.limited = false; state.dup = false; state.storageFail = false; });

  it("saves a valid registration (pending), its experience, photo and documents, and returns the Manpower ID", async () => {
    const full = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ";
    const r = await post({ full_length_photo: full }, { resume: PDF, id_proof: new Uint8Array([0xff, 0xd8, 0xff, 9]) });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, code: "MP-0012" });
    const person = state.inserts.find((i) => i.table === "manpower_people")!.row as Record<string, unknown>;
    expect(person).toMatchObject({ verification_status: "pending", source: "registration", mobile: "9876543210", photo_data_uri: JPG, work_experience: expect.stringContaining("Auto Expo") });
    expect(state.inserts.some((i) => i.table === "manpower_experience")).toBe(false); // work experience is one text field now
    expect(state.inserts.find((i) => i.table === "manpower_photos")?.row).toMatchObject({ person_id: "p-1", data_uri: full });
    expect(state.uploads).toHaveLength(2);
    expect(state.uploads.every((p) => p.startsWith("p-1/"))).toBe(true);
    expect(state.inserts.filter((i) => i.table === "manpower_documents").map((i) => (i.row as { kind: string }).kind).sort()).toEqual(["id_proof", "resume"]);
  });
  it("tells a bot it worked without saving anything", async () => {
    const r = await post({ website: "http://spam.example" });
    expect(r.status).toBe(200);
    expect(state.inserts).toHaveLength(0);
  });
  it("refuses a form submitted impossibly fast, over the rate limit, or from another site", async () => {
    expect((await post({ started_at: Date.now() - 500 })).status).toBe(400);
    state.limited = true;
    expect((await post({})).status).toBe(429);
    state.limited = false;
    expect((await post({}, {}, { origin: "http://evil.example", host: "localhost" })).status).toBe(403);
    expect(state.inserts).toHaveLength(0);
  });
  it("validates on the server: missing consent, bad mobile, no photo", async () => {
    const noConsent = await post({ consent: false });
    expect(noConsent.status).toBe(422);
    expect((noConsent.body.fieldErrors as Record<string, string>).consent).toBeTruthy();
    expect((await post({ mobile: "123" })).status).toBe(422);
    const noPhoto = await post({ photo_full: null, photo_thumb: null });
    expect(noPhoto.status).toBe(422);
    expect(state.inserts).toHaveLength(0);
  });
  it("refuses unsafe photos and files that are not what they claim", async () => {
    expect((await post({ photo_full: "data:text/html;base64,PGI+" })).status).toBe(422);
    const r = await post({}, { resume: new TextEncoder().encode("<script>x</script>") });
    expect(r.status).toBe(422);
    expect(state.inserts).toHaveLength(0);
  });
  it("does not create a second record for a mobile number that is already registered", async () => {
    state.dup = true;
    const r = await post({});
    expect(r.status).toBe(409);
    expect(String(r.body.error)).not.toMatch(/asha|verma/i); // nothing about the existing person is revealed
    expect(state.inserts.filter((i) => i.table !== "manpower_people")).toHaveLength(0);
  });
  it("rolls everything back when a document cannot be stored", async () => {
    state.storageFail = true;
    const r = await post({}, { resume: PDF });
    expect(r.status).toBe(500);
    expect(state.deleted).toContain("manpower_people:p-1");
  });
});

describe("work categories", () => {
  it("offers the full list, one person can have several, and the first is the primary one", () => {
    expect(CATEGORIES).toHaveLength(15);
    for (const l of ["Hostess", "Volunteer", "Brand Promoter", "Brand Ambassador", "Event Coordinator", "Event Supervisor", "Registration Staff", "Event Crew", "Production Crew", "Backstage Crew", "Hospitality Staff", "Usher", "Model", "Freelancer", "Other"]) expect(Object.values(CATEGORY_LABELS)).toContain(l);
    const r = registrationSchema.safeParse({ ...base, categories: ["usher", "model", "usher"] });
    expect(r.success).toBe(true);
    if (r.success) expect(registrationToRow(r.data, "x")).toMatchObject({ categories: ["usher", "model"], category: "usher" });
    expect(categoryNames({ category: "hostess", categories: ["hostess", "model"] })).toBe("Hostess, Model");
    expect(categoryNames({ category: "hostess" })).toBe("Hostess");
  });
  it("the admin form takes a list (or the old single category) and keeps them in step", () => {
    const person = { full_name: "Asha", mobile: "9876543210", experience_years: "1" };
    const many = personSchema.safeParse({ ...person, categories: ["model", "usher"] });
    expect(many.success && many.data).toMatchObject({ categories: ["model", "usher"], category: "model" });
    const single = personSchema.safeParse({ ...person, category: "hostess" });
    expect(single.success && single.data).toMatchObject({ categories: ["hostess"], category: "hostess" });
    expect(personSchema.safeParse(person).success).toBe(false);
    expect(personSchema.safeParse({ ...person, categories: ["wizard"] }).success).toBe(false);
  });
});
