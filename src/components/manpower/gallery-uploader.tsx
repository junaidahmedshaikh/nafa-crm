/* eslint-disable @next/next/no-img-element */
"use client";

import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GALLERY, PHOTO_ACCEPT, PHOTO_MAX_UPLOAD_BYTES, checkPhotoUri } from "@/lib/manpower/photo";

export type GalleryValue = { existing: { id: string; data_uri: string }[]; added: string[]; removed: string[] };

/** Crops to the same 3:4 portrait as the main photo (keeping the upper part) and shrinks it. */
async function prepareGalleryPhoto(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name)) throw new Error(`${file.name}: choose a JPG, JPEG, PNG or WEBP photo.`);
  if (file.size > PHOTO_MAX_UPLOAD_BYTES) throw new Error(`${file.name} is larger than 8 MB.`);
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error(`${file.name} could not be read as an image.`); });
  const target = GALLERY.width / GALLERY.height;
  let sw = bmp.width, sh = bmp.height, sx = 0, sy = 0;
  if (sw / sh > target) { const w = sh * target; sx = (sw - w) / 2; sw = w; } else { const h = sw / target; sy = Math.max(0, (sh - h) * 0.2); sh = h; }
  const c = document.createElement("canvas");
  c.width = GALLERY.width; c.height = GALLERY.height;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Your browser could not process the photo.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); // transparent PNGs get a white background
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  bmp.close();
  const uri = c.toDataURL("image/jpeg", 0.84);
  const bad = checkPhotoUri(uri, GALLERY.maxBytes);
  if (bad) throw new Error(bad);
  return uri;
}

/** Several extra photos at once: pick many files, preview them, remove any. Up to GALLERY.max in total. */
export function GalleryUploader({ value, onChange, error, max = GALLERY.max, title = "More photographs", hint }: { value: GalleryValue; onChange: (v: GalleryValue) => void; error?: string; max?: number; title?: string; hint?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const kept = value.existing.filter((p) => !value.removed.includes(p.id));
  const total = kept.length + value.added.length;
  const room = max - total;

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true); setProblem("");
    const list = [...files];
    const notes: string[] = [];
    if (list.length > room) notes.push(`Only ${room} more photo${room === 1 ? "" : "s"} fit (maximum ${max}); the rest were skipped.`);
    const made: string[] = [];
    for (const f of list.slice(0, Math.max(0, room))) {
      try { made.push(await prepareGalleryPhoto(f)); } catch (e) { notes.push(e instanceof Error ? e.message : "A photo could not be added."); }
    }
    if (made.length) onChange({ ...value, added: [...value.added, ...made] });
    setProblem(notes.join(" "));
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  const tile = "relative h-28 w-[84px] overflow-hidden rounded-md border border-border bg-surface-muted";
  const btn = "absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white hover:bg-black";
  const msg = problem || error;
  return (
    <div className="space-y-2 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{title} <span className="font-normal text-muted">({total}/{max})</span></p>
          <p className="text-xs text-muted">{hint ?? `Add several at once: full-length, close-up or event shots. The first ${GALLERY.inPdf} appear on the shared PDF.`}</p>
        </div>
        <input ref={input} type="file" multiple={max > 1} accept={PHOTO_ACCEPT} className="sr-only" aria-label="Choose additional photographs" onChange={(e) => void pick(e.target.files)} />
        <Button size="sm" loading={busy} disabled={room <= 0} onClick={() => input.current?.click()}><ImagePlus className="h-4 w-4" aria-hidden />Add photos</Button>
      </div>
      {total > 0 && (
        <ul className="flex flex-wrap gap-2">
          {kept.map((p) => (
            <li key={p.id} className={tile}>
              <img src={p.data_uri} alt="Profile photo" className="h-full w-full object-cover" />
              <button type="button" aria-label="Remove this photo" onClick={() => onChange({ ...value, removed: [...value.removed, p.id] })} className={btn}><X className="h-3 w-3" /></button>
            </li>
          ))}
          {value.added.map((u, i) => (
            <li key={`${i}-${u.slice(-24)}`} className={tile}>
              <img src={u} alt="New photo" className="h-full w-full object-cover" />
              <span className="absolute bottom-0 left-0 right-0 bg-black/60 text-center text-[10px] text-white">New</span>
              <button type="button" aria-label="Remove this new photo" onClick={() => onChange({ ...value, added: value.added.filter((_, j) => j !== i) })} className={btn}><X className="h-3 w-3" /></button>
            </li>
          ))}
        </ul>
      )}
      {msg && <p role="alert" className="text-xs text-danger">{msg}</p>}
    </div>
  );
}
