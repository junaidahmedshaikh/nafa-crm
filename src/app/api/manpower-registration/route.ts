import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { GALLERY, PHOTO_FULL, PHOTO_THUMB, checkPhotoUri } from "@/lib/manpower/photo";
import { REG_LIMITS, checkUpload, registrationSchema, registrationToRow, type UploadKind } from "@/lib/manpower/registration";
import { personCode } from "@/lib/manpower/repo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const BUCKET = "manpower-docs";
const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/manpower-registration — the public "Join the NAFA Events Team" form (no CRM login).
 * Defences, in order: same-site origin, per-IP rate limit, honeypot + minimum fill time, full server-side validation,
 * content-checked uploads, duplicate mobile numbers refused. The service-role key never leaves the server, and the
 * response never reveals anything about existing records beyond "this number is already registered".
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin) { try { if (new URL(origin).host !== request.headers.get("host")) return reply({ ok: false, error: "Cross-site request refused." }, 403); } catch { return reply({ ok: false, error: "Bad request." }, 400); } }

  const ip = (request.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim().slice(0, 64);
  if (!(await rateLimit(`ip:${ip}:manreg`, REG_LIMITS.perIpPerHour, 3600, { failClosed: true })) || !(await rateLimit("all:manreg", 300, 3600, { failClosed: true }))) {
    return reply({ ok: false, error: "Too many registrations from this connection. Please try again in an hour." }, 429);
  }

  let form: FormData;
  try { form = await request.formData(); } catch { return reply({ ok: false, error: "The form could not be read. Please try again." }, 400); }
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(String(form.get("data") ?? "{}")); } catch { return reply({ ok: false, error: "The form could not be read. Please try again." }, 400); }

  // Bots fill every field and submit instantly. A hidden field and a minimum time catch most of them; the bot is told it worked.
  if (typeof raw.website === "string" && raw.website.trim()) return reply({ ok: true, code: "MP-0000" });
  const elapsed = (Date.now() - Number(raw.started_at)) / 1000;
  if (!Number.isFinite(elapsed) || elapsed < REG_LIMITS.minFillSeconds) return reply({ ok: false, error: "Please take a moment to review your details, then submit again." }, 400);

  const parsed = registrationSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) { const k = i.path.join("."); if (!fieldErrors[k]) fieldErrors[k] = i.message; }
    return reply({ ok: false, error: "Please fix the highlighted fields.", fieldErrors }, 422);
  }

  // Photographs (already cropped and shrunk by the browser; re-checked here).
  const photoFull = raw.photo_full, photoThumb = raw.photo_thumb, fullLength = raw.full_length_photo;
  if (!photoFull || !photoThumb) return reply({ ok: false, error: "Please add a recent profile photograph.", fieldErrors: { photo: "A profile photograph is required" } }, 422);
  const photoBad = checkPhotoUri(photoFull, PHOTO_FULL.maxBytes) ?? checkPhotoUri(photoThumb, PHOTO_THUMB.maxBytes) ?? (fullLength ? checkPhotoUri(fullLength, GALLERY.maxBytes) : null);
  if (photoBad) return reply({ ok: false, error: photoBad, fieldErrors: { photo: photoBad } }, 422);

  // Documents.
  const files: { kind: UploadKind; bytes: Uint8Array; name: string; type: string; ext: string }[] = [];
  for (const kind of ["resume", "id_proof"] as const) {
    const f = form.get(kind);
    if (!(f instanceof File) || f.size === 0) continue;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const c = checkUpload(bytes, kind);
    if (!c.ok) return reply({ ok: false, error: c.error, fieldErrors: { [kind]: c.error } }, 422);
    files.push({ kind, bytes, name: f.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || `${kind}.${c.ext}`, type: c.type, ext: c.ext });
  }

  let admin;
  try { admin = createAdminClient(); } catch { return reply({ ok: false, error: "Registration is temporarily unavailable. Please try again later." }, 503); }

  const row = {
    ...registrationToRow(parsed.data, new Date().toISOString()),
    photo_data_uri: photoFull as string, photo_thumb_uri: photoThumb as string,
  };
  const { data: person, error } = await admin.from("manpower_people").insert(row).select("id, code").single();
  if (error) {
    if (error.code === "23505") return reply({ ok: false, error: "This mobile number is already registered with us. Our team will contact you if there is a suitable opportunity.", fieldErrors: { mobile: "Already registered" } }, 409);
    console.error("[manpower registration insert]", error.message);
    return reply({ ok: false, error: "We could not save your registration. Please try again." }, 500);
  }

  const uploaded: string[] = [];
  const undo = async () => {
    if (uploaded.length) await admin.storage.from(BUCKET).remove(uploaded).catch(() => {});
    await admin.from("manpower_people").delete().eq("id", person.id); // children go with it
  };
  try {
    if (fullLength) {
      const { error: e2 } = await admin.from("manpower_photos").insert({ person_id: person.id, position: 0, data_uri: fullLength as string });
      if (e2) throw new Error(e2.message);
    }
    for (const f of files) {
      const path = `${person.id}/${f.kind}-${randomUUID()}.${f.ext}`;
      const { error: e3 } = await admin.storage.from(BUCKET).upload(path, f.bytes, { contentType: f.type, upsert: false });
      if (e3) throw new Error(`storage: ${e3.message}`);
      uploaded.push(path);
      const { error: e4 } = await admin.from("manpower_documents").insert({ person_id: person.id, kind: f.kind, storage_path: path, filename: f.name, content_type: f.type, size_bytes: f.bytes.length });
      if (e4) throw new Error(e4.message);
    }
  } catch (e) {
    console.error("[manpower registration]", (e as Error).message);
    await undo();
    const storage = /storage/i.test((e as Error).message);
    return reply({ ok: false, error: storage ? "Your documents could not be uploaded. Please try again, or submit without them." : "We could not save your registration. Please try again." }, 500);
  }

  return reply({ ok: true, code: personCode(person.code) });
}
