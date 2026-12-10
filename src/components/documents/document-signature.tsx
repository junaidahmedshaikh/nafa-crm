"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/layout";
import { SignatureUploader } from "@/components/documents/signature-uploader";
import { setDocumentSignature } from "@/lib/actions/documents";
import type { SignatureMode } from "@/lib/documents/signature";

/** Per-document signature choice, shown in the sidebar of a quotation / invoice / proposal. Editable while the document is a draft. */
export function DocumentSignature({
  type, id, editable, mode: initialMode, customUri, companyHasSignature, companyOn, ready, stamp: initialStamp,
}: {
  type: "quotation" | "invoice" | "proposal" | "purchase_order"; id: string; editable: boolean; mode: SignatureMode; customUri: string | null;
  companyHasSignature: boolean; companyOn: boolean; ready: boolean; /** Set only for purchase orders, which can also print the company stamp. */ stamp?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<SignatureMode>(initialMode);
  const [uri, setUri] = useState<string | null>(customUri);
  const [stamp, setStamp] = useState(initialStamp);
  const [err, setErr] = useState<string | undefined>();
  const dirty = stamp !== initialStamp || mode !== initialMode || (mode === "custom" && uri !== customUri);

  const defaultNote = !companyHasSignature ? "No company signature uploaded yet (Settings → Documents)." : companyOn ? "Prints the saved company signature." : "Company signature is switched off in settings.";
  const options: { value: SignatureMode; label: string; note?: string }[] = [
    { value: "default", label: "Company signature", note: defaultNote },
    { value: "off", label: "No signature" },
    { value: "custom", label: "Upload a different signature for this document" },
  ];

  function save() {
    setErr(undefined);
    start(async () => {
      const r = await setDocumentSignature(type, id, { mode, data_uri: mode === "custom" ? uri : null, stamp });
      if (r.ok) { toast.success("Signature updated"); router.refresh(); return; }
      setErr(r.fieldErrors?.signature); toast.error(r.error);
    });
  }

  return (
    <Card>
      <CardHeader title={initialStamp === undefined ? "Signature" : "Signature & stamp"} />
      <div className="space-y-3 p-5">
        {!ready ? (
          <p className="text-sm text-muted">Signatures are not enabled yet — run the signature database update first.</p>
        ) : !editable ? (
          <p className="text-sm text-muted">{initialStamp === undefined ? "The signature is fixed when a document is issued. To change it, create a revision or a new draft." : "This order is closed, so its signature and stamp can no longer change."}</p>
        ) : (
          <>
            <fieldset className="space-y-2">
              <legend className="sr-only">Signature for this document</legend>
              {options.map((o) => (
                <label key={o.value} className="flex cursor-pointer items-start gap-2 text-sm">
                  <input type="radio" name={`sig-${id}`} className="mt-1 h-4 w-4" checked={mode === o.value} onChange={() => setMode(o.value)} />
                  <span><span className="font-medium">{o.label}</span>{o.note && <span className="block text-xs text-muted">{o.note}</span>}</span>
                </label>
              ))}
            </fieldset>
            {stamp !== undefined && <label className="flex items-center gap-2 border-t border-border pt-3 text-sm font-medium"><input type="checkbox" className="h-4 w-4" checked={stamp} onChange={(e) => setStamp(e.target.checked)} />Print the company stamp</label>}
            {mode === "custom" && <SignatureUploader value={uri} onChange={setUri} error={err} />}
            <div className="flex justify-end"><Button size="sm" variant="primary" loading={pending} disabled={!dirty || (mode === "custom" && !uri)} onClick={save}>Apply</Button></div>
          </>
        )}
      </div>
    </Card>
  );
}
