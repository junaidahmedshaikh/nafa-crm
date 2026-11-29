import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { getFinanceAccess } from "@/lib/finance/repo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/manpower/{id}/documents/{docId} — opens a résumé or ID proof.
 * The row is read with the viewer's own session, so row-level security decides who may see it (ID proofs: admin / management /
 * accounts only). Only then is a 60-second signed link created for the private storage file; the file is never publicly addressable.
 */
export async function GET(_req: Request, { params }: RouteContext<"/api/manpower/[id]/documents/[docId]">) {
  const member = await getMember();
  if ("reason" in member) {
    const anon = member.reason === "anonymous";
    return NextResponse.json({ error: anon ? "Not signed in" : "Not authorised" }, { status: anon ? 401 : 403 });
  }
  const { id, docId } = await params;
  if (!isUuid(id) || !isUuid(docId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const { supabase } = member.ctx;
    const access = await getFinanceAccess(supabase);
    if (!access.any) return NextResponse.json({ error: "Not authorised" }, { status: 403 });
    const { data: doc } = await supabase.from("manpower_documents").select("storage_path, filename, kind").eq("id", docId).eq("person_id", id).maybeSingle();
    if (!doc) return NextResponse.json({ error: "Document not found, or you do not have access to it" }, { status: 404 });
    const { data, error } = await createAdminClient().storage.from("manpower-docs").createSignedUrl(doc.storage_path as string, 60, { download: false });
    if (error || !data?.signedUrl) return NextResponse.json({ error: "The file could not be opened" }, { status: 502 });
    return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[manpower document]", e);
    return NextResponse.json({ error: "The file could not be opened" }, { status: 500 });
  }
}
