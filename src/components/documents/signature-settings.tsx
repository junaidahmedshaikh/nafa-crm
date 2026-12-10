/* eslint-disable @next/next/no-img-element */
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Stamp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import { SignatureUploader } from "@/components/documents/signature-uploader";
import { saveCompanySignature } from "@/lib/actions/documents";
import { SIGNATURE_RATIO, SIGNATURE_WIDTH, type SignatureAlign } from "@/lib/documents/signature";

const FLEX: Record<SignatureAlign, string> = { left: "items-start text-left", center: "items-center text-center", right: "items-end text-right" };

/** How a signature sits above the signatory line — the same stacking the PDFs use. */
export function SignaturePreview({ uri, width, align, label }: { uri: string | null; width: number; align: SignatureAlign; label: string }) {
  return (
    <div className={`flex flex-col rounded-md border border-border bg-white p-4 text-neutral-900 ${FLEX[align]}`} aria-label="Signature placement preview">
      <div style={{ width: `${width * 1.2}px`, height: `${width * 1.2 * SIGNATURE_RATIO}px`, maxWidth: "100%" }} className="flex items-end">
        {uri ? <img src={uri} alt="" className="h-full w-full object-contain" style={{ objectPosition: `${align} bottom` }} /> : <span className="w-full border-b border-dashed border-neutral-300" />}
      </div>
      <p className="mt-1 text-[13px] font-bold">{label}</p>
      <p className="text-xs text-neutral-500">Authorised Signatory</p>
    </div>
  );
}

export function SignatureSettings({
  initial, signatoryLabel, canEdit, ready, stampDataUri,
}: { initial: { data_uri: string | null; width_pt: number; align: SignatureAlign; show: boolean }; signatoryLabel: string; canEdit: boolean; ready: boolean; stampDataUri?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [uri, setUri] = useState<string | null>(initial.data_uri);
  const [width, setWidth] = useState(initial.width_pt);
  const [align, setAlign] = useState<SignatureAlign>(initial.align);
  const [show, setShow] = useState(initial.show);
  const [err, setErr] = useState<string | undefined>();
  const dis = !canEdit || !ready;
  const dirty = uri !== initial.data_uri || width !== initial.width_pt || align !== initial.align || show !== initial.show;

  function save() {
    setErr(undefined);
    start(async () => {
      const r = await saveCompanySignature({ data_uri: uri === initial.data_uri ? undefined : uri, width_pt: width, align, show });
      if (r.ok) { toast.success("Company signature saved"); router.refresh(); return; }
      setErr(r.fieldErrors?.signature); toast.error(r.error);
    });
  }

  return (
    <section className="rounded-lg border border-border bg-surface p-5" aria-labelledby="sig-h">
      <h2 id="sig-h" className="text-sm font-semibold">Company signature</h2>
      <p className="mb-4 mt-0.5 text-xs text-muted">The authorised signature printed above the signatory name on quotations, invoices, proposals and purchase orders. Uses the NAFA Events company stamp by default unless replaced.</p>
      {!ready && <p className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">Run the database update <code>supabase/migrations/20261128000001_signature_upload.sql</code> once to enable signatures.</p>}
      {ready && !canEdit && <p className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">Only an administrator can change the company signature.</p>}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <SignatureUploader value={uri} onChange={setUri} disabled={dis} error={err} />
          {stampDataUri && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" disabled={dis || uri === stampDataUri} onClick={() => { setErr(undefined); setUri(stampDataUri); setShow(true); }}>
                <Stamp className="h-4 w-4" aria-hidden />
                {uri === stampDataUri ? "Using NAFA company stamp" : "Use NAFA company stamp"}
              </Button>
            </div>
          )}
          <Field label={`Size — ${width} pt wide`} hint="Height follows the image shape.">
            {(p) => <input {...p} type="range" min={SIGNATURE_WIDTH.min} max={SIGNATURE_WIDTH.max} step={5} value={width} disabled={dis} onChange={(e) => setWidth(Number(e.target.value))} className="w-full accent-[var(--color-accent,currentColor)]" />}
          </Field>
          <Field label="Alignment">
            {(p) => <Select {...p} value={align} disabled={dis} onChange={(e) => setAlign(e.target.value as SignatureAlign)}><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></Select>}
          </Field>
          <label className="flex items-center gap-2 text-[13px] font-medium"><input type="checkbox" className="h-4 w-4" checked={show} disabled={dis} onChange={(e) => setShow(e.target.checked)} />Print the company signature on documents by default</label>
        </div>
        <div className="space-y-2">
          <p className="text-[13px] font-medium">Preview</p>
          <SignaturePreview uri={uri} width={width} align={align} label={signatoryLabel} />
        </div>
      </div>
      {canEdit && ready && <div className="mt-5 flex justify-end"><Button variant="primary" loading={pending} disabled={!dirty} onClick={save}>Save signature</Button></div>}
    </section>
  );
}
