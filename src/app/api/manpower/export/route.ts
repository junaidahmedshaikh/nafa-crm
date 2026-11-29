import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { todayIST } from "@/lib/documents/repo";
import { getFinanceAccess } from "@/lib/finance/repo";
import { VERIFICATION_LABELS, categoryNames, WORK_MODE_LABELS, ageFrom, formatHeight, yesNo } from "@/lib/manpower/calc";
import { listPeople, personCode, type PersonRow } from "@/lib/manpower/repo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/** GET /api/manpower/export?… (same filters as the Manpower page) — Excel-compatible CSV of every matching person. Managers only: it holds contact details. */
export async function GET(request: Request) {
  const member = await getMember();
  if ("reason" in member) {
    const anon = member.reason === "anonymous";
    return NextResponse.json({ error: anon ? "Not signed in" : "Not authorised" }, { status: anon ? 401 : 403 });
  }
  try {
    const { supabase } = member.ctx;
    const access = await getFinanceAccess(supabase);
    if (!access.manage) return NextResponse.json({ error: "Only admin, management and accounts can export manpower records" }, { status: 403 });
    const sp = new URL(request.url).searchParams;
    const g = (k: string) => (sp.get(k) ?? "").trim().slice(0, 100);
    const filters = { q: g("q"), category: g("category"), city: g("city"), area: g("area"), language: g("language"), minExperience: Number(g("exp")) || 0, availability: g("availability"), verification: g("verification"), workMode: g("workMode"), minSalary: Number(g("minSalary")) || 0, maxSalary: Number(g("maxSalary")) || 0, active: g("active") };
    const rows: PersonRow[] = [];
    for (let page = 1; page <= 20; page++) {
      const r = await listPeople(supabase, { ...filters, page, pageSize: 200 });
      rows.push(...r.rows);
      if (rows.length >= r.total || r.rows.length === 0) break;
    }
    const today = todayIST();
    const csv = toCsv(rows, [
      { header: "Manpower ID", value: (r) => personCode(r.code) },
      { header: "Name", value: (r) => r.full_name },
      { header: "Work categories", value: (r) => categoryNames(r) },
      { header: "Verification", value: (r) => (r.verification_status ? VERIFICATION_LABELS[r.verification_status] : "") },
      { header: "Active", value: (r) => (r.is_active === false ? "Inactive" : "Active") },
      { header: "Registered on", value: (r) => (r.registered_at ?? "").slice(0, 10) },
      { header: "Age", value: (r) => ageFrom(r.date_of_birth, today) ?? "" },
      { header: "Gender", value: (r) => r.gender },
      { header: "Mobile", value: (r) => r.mobile },
      { header: "WhatsApp", value: (r) => r.whatsapp ?? "" },
      { header: "Email", value: (r) => r.email },
      { header: "City", value: (r) => r.city },
      { header: "Area", value: (r) => r.area ?? "" },
      { header: "Address", value: (r) => r.address ?? "" },
      { header: "Height", value: (r) => formatHeight(r.height_cm) },
      { header: "Weight (kg)", value: (r) => (r.weight_kg ? Number(r.weight_kg) : "") },
      { header: "Languages", value: (r) => r.languages.join(", ") },
      { header: "Education", value: (r) => r.education ?? "" },
      { header: "Occupation", value: (r) => r.occupation ?? "" },
      { header: "Experience (years)", value: (r) => Number(r.experience_years) },
      { header: "Previous company / agency", value: (r) => r.previous_agency ?? "" },
      { header: "Preferred work", value: (r) => r.preferred_work ?? "" },
      { header: "Preferred locations", value: (r) => r.preferred_locations ?? "" },
      { header: "Corporate events", value: (r) => yesNo(r.avail_corporate) },
      { header: "Weddings", value: (r) => yesNo(r.avail_weddings) },
      { header: "Brand activations", value: (r) => yesNo(r.avail_brand_activation) },
      { header: "Mall promotions", value: (r) => yesNo(r.avail_mall) },
      { header: "Outdoor events", value: (r) => yesNo(r.avail_outdoor) },
      { header: "Willing to travel", value: (r) => yesNo(r.willing_to_travel) },
      { header: "Expected daily payment", value: (r) => (r.expected_daily_salary ? Number(r.expected_daily_salary) : "") },
      { header: "Availability type", value: (r) => (r.work_mode ? WORK_MODE_LABELS[r.work_mode] : "") },
      { header: "Admin notes", value: (r) => r.notes ?? "" },
    ]);
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="NAFA_Manpower_${today}.csv"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[manpower export]", e);
    return NextResponse.json({ error: "Could not export the records" }, { status: 500 });
  }
}
