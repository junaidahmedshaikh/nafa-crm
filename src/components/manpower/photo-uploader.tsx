"use client";

import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PersonAvatar } from "@/components/manpower/person-avatar";
import { PHOTO_ACCEPT, PHOTO_FULL, PHOTO_MAX_UPLOAD_BYTES, PHOTO_THUMB, checkPhotoUri } from "@/lib/manpower/photo";

export type PhotoValue = { action: "keep" | "set" | "remove"; full: string | null; thumb: string | null };

/** Crops to a 3:4 portrait (keeping the upper part, where faces are) and makes a small square thumbnail. */
async function prepare(file: File): Promise<{ full: string; thumb: string }> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name)) throw new Error("Choose a JPG, JPEG, PNG or WEBP photo.");
  if (file.size > PHOTO_MAX_UPLOAD_BYTES) throw new Error("That photo is larger than 8 MB. Choose a smaller file.");
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error("That file could not be read as an image."); });
  const target = PHOTO_FULL.width / PHOTO_FULL.height;
  let sw = bmp.width, sh = bmp.height, sx = 0, sy = 0;
  if (sw / sh > target) { const w = sh * target; sx = (sw - w) / 2; sw = w; } // too wide: trim the sides
  else { const h = sw / target; sy = Math.max(0, (sh - h) * 0.2); sh = h; } // too tall: trim mostly from the bottom
  const draw = (w: number, h: number, srcRect: [number, number, number, number], q: number) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"); if (!ctx) throw new Error("Your browser could not process the photo.");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // transparent PNGs get a white background
    ctx.drawImage(bmp, ...srcRect, 0, 0, w, h);
    return c.toDataURL("image/jpeg", q);
  };
  const full = draw(PHOTO_FULL.width, PHOTO_FULL.height, [sx, sy, sw, sh], 0.86);
  const side = Math.min(sw, sh * 0.75); // square from the top part of the portrait crop (the face)
  const thumb = draw(PHOTO_THUMB.size, PHOTO_THUMB.size, [sx + (sw - side) / 2, sy, side, side], 0.8);
  bmp.close();
  const bad = checkPhotoUri(full, PHOTO_FULL.maxBytes) ?? checkPhotoUri(thumb, PHOTO_THUMB.maxBytes);
  if (bad) throw new Error(bad);
  return { full, thumb };
}

/** Prominent profile-photo field: shows the current photo (or a placeholder), with Upload / Change and Remove. */
export function PhotoUploader({ value, onChange, personName, existingThumb, error }: { value: PhotoValue; onChange: (v: PhotoValue) => void; personName: string; existingThumb?: string | null; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const shown = value.action === "set" ? value.full : value.action === "remove" ? null : existingThumb ?? null;

  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true); setProblem("");
    try { const r = await prepare(f); onChange({ action: "set", full: r.full, thumb: r.thumb }); } catch (e) { setProblem(e instanceof Error ? e.message : "The photo could not be added."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  const msg = problem || error;
  return (
    <div className="flex items-center gap-5 rounded-lg border border-border bg-surface-muted/40 p-4">
      <PersonAvatar src={shown} name={personName || "New person"} size={112} rounded="lg" className="border border-border" />
      <div className="space-y-2">
        <div>
          <p className="text-sm font-semibold">Profile photograph</p>
          <p className="text-xs text-muted">A clear, front-facing photo. JPG, JPEG, PNG or WEBP — it is cropped to a portrait automatically.</p>
        </div>
        <input ref={input} type="file" accept={PHOTO_ACCEPT} className="sr-only" aria-label="Choose profile photograph" onChange={(e) => void pick(e.target.files?.[0])} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" loading={busy} onClick={() => input.current?.click()}><Camera className="h-4 w-4" aria-hidden />{shown ? "Change photo" : "Upload photo"}</Button>
          {shown && <Button size="sm" variant="danger-outline" onClick={() => { setProblem(""); onChange({ action: "remove", full: null, thumb: null }); }}><Trash2 className="h-4 w-4" aria-hidden />Remove</Button>}
        </div>
        {msg && <p role="alert" className="text-xs text-danger">{msg}</p>}
      </div>
    </div>
  );
}
