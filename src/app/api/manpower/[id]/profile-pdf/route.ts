import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { getFinanceAccess } from "@/lib/finance/repo";
import { buildProfileCatalogue } from "@/lib/manpower/catalogue";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** GET /api/manpower/{id}/profile-pdf — one person's client-ready profile. Contact details are never included. */
export async function GET(_req: Request, { params }: RouteContext<"/api/manpower/[id]/profile-pdf">) {
  const member = await getMember();
  if ("reason" in member) {
    const anon = member.reason === "anonymous";
    return NextResponse.json({ error: anon ? "Not signed in" : "Not authorised" }, { status: anon ? 401 : 403 });
  }
  const { id } = await params;
  try {
    const access = await getFinanceAccess(member.ctx.supabase);
    if (!access.any) return NextResponse.json({ error: "Not authorised" }, { status: 403 });
    const built = await buildProfileCatalogue(member.ctx.supabase, [id]);
    if (!built) return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    const name = built.profiles[0].full_name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "Profile";
    return new NextResponse(new Uint8Array(built.pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="NAFA_Profile_${name}_${built.today}.pdf"`, "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    console.error("[profile pdf]", e);
    return NextResponse.json({ error: `Could not generate the PDF: ${(e as Error).message.split("\n")[0].slice(0, 200)}` }, { status: 500 });
  }
}
