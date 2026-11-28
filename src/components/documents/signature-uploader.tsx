/* eslint-disable @next/next/no-img-element */
"use client";

import { useId, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGNATURE_ACCEPT, SIGNATURE_MAX_PX, SIGNATURE_MAX_UPLOAD_BYTES, checkSignatureUri } from "@/lib/documents/signature";

/** Reads a PNG/JPEG, downsizes it in the browser (keeping PNG transparency) and returns a small data URI. */
async function prepare(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g)$/i.test(file.type) || !/\.(png|jpe?g)$/i.test(file.name)) throw new Error("Choose a PNG, JPG or JPEG image.");
  if (file.size > SIGNATURE_MAX_UPLOAD_BYTES) throw new Error("That image is larger than 3 MB. Choose a smaller file.");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That file could not be read as an image."); });
  const scale = Math.min(1, SIGNATURE_MAX_PX / bitmap.width, SIGNATURE_MAX_PX / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not process the image.");
  const jpeg = /jpe?g$/i.test(file.type);
  if (jpeg) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const uri = canvas.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.92);
  const bad = checkSignatureUri(uri);
  if (bad) throw new Error(bad);
  return uri;
}

/** File picker + preview (on a checkerboard so transparency is visible) with Replace / Remove. Controlled: value is a data URI or null. */
export function SignatureUploader({ value, onChange, disabled, error }: { value: string | null; onChange: (uri: string | null) => void; disabled?: boolean; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true); setProblem(null);
    try { onChange(await prepare(file)); } catch (e) { setProblem(e instanceof Error ? e.message : "The image could not be added."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  const shown = problem ?? error;
  return (
    <div className="space-y-2">
      <div
        className="flex min-h-28 items-center justify-center rounded-md border border-dashed border-border p-3"
        style={{ backgroundImage: "repeating-conic-gradient(rgba(127,127,127,.12) 0% 25%, transparent 0% 50%)", backgroundSize: "14px 14px" }}
      >
        {value ? <img src={value} alt="Signature preview" className="max-h-24 max-w-full object-contain" /> : <p className="text-center text-xs text-muted">No signature uploaded</p>}
      </div>
      <input ref={input} id={id} type="file" accept={SIGNATURE_ACCEPT} className="sr-only" disabled={disabled || busy} onChange={(e) => void pick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={disabled} loading={busy} onClick={() => input.current?.click()}><ImagePlus className="h-4 w-4" aria-hidden />{value ? "Replace" : "Upload signature"}</Button>
        {value && <Button size="sm" variant="danger-outline" disabled={disabled || busy} onClick={() => { setProblem(null); onChange(null); }}><Trash2 className="h-4 w-4" aria-hidden />Remove</Button>}
        <span className="text-xs text-muted">PNG, JPG or JPEG · transparent PNG works best</span>
      </div>
      {shown && <p role="alert" className="text-xs text-danger">{shown}</p>}
    </div>
  );
}
