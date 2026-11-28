import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { htmlToPdf } from "@/lib/documents/pdf";
import { getDocSettings, todayIST } from "@/lib/documents/repo";
import { getFinanceAccess, projectCode } from "@/lib/finance/repo";
import { ACTIVE_STATUSES } from "@/lib/manpower/calc";
import { renderDeploymentSheetHtml } from "@/lib/manpower/deployment-sheet";
import { getProjectManpower, personCode } from "@/lib/manpower/repo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** GET /api/projects/{id}/deployment-sheet — PDF of the people deployed on a project. Authenticated and RLS-scoped. */
export async function GET(_req: Request, { params }: RouteContext<"/api/projects/[id]/deployment-sheet">) {
  const member = await getMember();
  if ("reason" in member) {
    const anon = member.reason === "anonymous";
    return NextResponse.json({ error: anon ? "Not signed in" : "Not authorised" }, { status: anon ? 401 : 403 });
  }
  const { id } = await params;
  const { supabase } = member.ctx;
  try {
    const access = await getFinanceAccess(supabase);
    if (!access.any) return NextResponse.json({ error: "Not authorised" }, { status: 403 });
    const data = await getProjectManpower(supabase, id);
    if (!data) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const { data: proj } = await supabase.from("projects").select("project_number, manager:profiles!projects_manager_id_fkey(full_name)").eq("id", id).maybeSingle();
    const manager = (proj as { manager?: { full_name: string } | { full_name: string }[] | null } | null)?.manager;
    const settings = await getDocSettings();
    const rows = data.assignments
      .filter((a) => ACTIVE_STATUSES.includes(a.status) && a.person)
      .map((a) => ({
        name: a.person!.full_name, code: personCode(a.person!.code), mobile: a.person!.mobile, category: a.person!.category, role: a.role, start_date: a.start_date, end_date: a.end_date,
        shift_start: a.shift_start, shift_end: a.shift_end, reporting_time: a.reporting_time, reporting_location: a.reporting_location, instructions: a.instructions,
      }));
    const html = renderDeploymentSheetHtml({
      project: { name: data.project.name, code: projectCode((proj as { project_number: number } | null)?.project_number ?? 0), client: data.project.company_name, start_date: data.project.start_date, end_date: data.project.end_date, venue: data.project.location },
      company: { name: settings.company_name, phone: settings.company_phone, email: settings.company_email },
      manager: (Array.isArray(manager) ? manager[0]?.full_name : manager?.full_name) ?? "",
      generatedOn: todayIST(), rows,
    });
    const { pdf } = await htmlToPdf(html);
    const file = `Deployment-${data.project.name.replace(/[^A-Za-z0-9]+/g, "").slice(0, 40) || "Project"}.pdf`;
    return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${file}"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[deployment sheet]", e);
    return NextResponse.json({ error: `Could not generate the deployment sheet: ${(e as Error).message.split("\n")[0].slice(0, 200)}` }, { status: 500 });
  }
}
