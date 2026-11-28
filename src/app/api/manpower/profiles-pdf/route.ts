import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { getFinanceAccess } from "@/lib/finance/repo";
import { buildProfileCatalogue } from "@/lib/manpower/catalogue";
import { PDF_MAX_PROFILES } from "@/lib/manpower/limits";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** POST /api/manpower/profiles-pdf (form field "ids", comma separated) — one consolidated, client-ready PDF. Contact details are never included. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return NextResponse.json({ error: "Cross-site request refused" }, { status: 403 });
  const member = await getMember();
  if ("reason" in member) {
    const anon = member.reason === "anonymous";
    return NextResponse.json({ error: anon ? "Not signed in" : "Not authorised" }, { status: anon ? 401 : 403 });
  }
  try {
    const access = await getFinanceAccess(member.ctx.supabase);
    if (!access.any) return NextResponse.json({ error: "Not authorised" }, { status: 403 });
    const form = await request.formData();
    const ids = String(form.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!ids.length) return NextResponse.json({ error: "Select at least one profile" }, { status: 400 });
    if (ids.length > PDF_MAX_PROFILES) return NextResponse.json({ error: `Select up to ${PDF_MAX_PROFILES} profiles per PDF` }, { status: 400 });
    const built = await buildProfileCatalogue(member.ctx.supabase, ids);
    if (!built) return NextResponse.json({ error: "None of the selected profiles could be found" }, { status: 404 });
    return new NextResponse(new Uint8Array(built.pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="NAFA_Manpower_Profiles_${built.today}.pdf"`, "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    console.error("[profiles pdf]", e);
    return NextResponse.json({ error: `Could not generate the PDF: ${(e as Error).message.split("\n")[0].slice(0, 200)}` }, { status: 500 });
  }
}
