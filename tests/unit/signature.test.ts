import { describe, expect, it } from "vitest";
import { resolveSignature, type DocSettings } from "@/lib/documents/build";
import { checkSignatureUri } from "@/lib/documents/signature";
import { sampleInvoice, sampleQuotation } from "@/lib/documents/samples";
import { renderInvoiceHtml } from "@/lib/documents/templates/invoice";
import { renderQuotationHtml } from "@/lib/documents/templates/quotation";
import { renderProposalHtml } from "@/lib/documents/templates/proposal";
import type { ProposalRender } from "@/lib/documents/types";

// 1×1 transparent PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const JPG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

const base = { signature_data_uri: PNG, signature_width_pt: 120, signature_align: "center", show_signature: true } as DocSettings;

describe("signature validation", () => {
  it("accepts PNG and JPEG data URIs", () => {
    expect(checkSignatureUri(PNG)).toBeNull();
    expect(checkSignatureUri(JPG)).toBeNull();
  });
  it("rejects other types, spoofed content and oversize images", () => {
    expect(checkSignatureUri("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toMatch(/PNG, JPG/);
    expect(checkSignatureUri("data:image/png;base64,AAAA")).toMatch(/not a valid/);
    expect(checkSignatureUri("javascript:alert(1)")).toMatch(/PNG, JPG/);
    expect(checkSignatureUri(`data:image/png;base64,iVBORw0KGgo${"A".repeat(600_000)}`)).toMatch(/too large/);
    expect(checkSignatureUri(null)).not.toBeNull();
  });
});

describe("resolveSignature", () => {
  it("uses the company signature by default with its size and alignment", () => {
    expect(resolveSignature(base)).toEqual({ data_uri: PNG, width_pt: 120, align: "center" });
  });
  it("prints nothing when none is uploaded, the master switch is off, or the document opts out", () => {
    expect(resolveSignature({ ...base, signature_data_uri: null })).toBeNull();
    expect(resolveSignature({ ...base, show_signature: false })).toBeNull();
    expect(resolveSignature(base, { signature_mode: "off" })).toBeNull();
  });
  it("lets a document use its own image without touching the company one", () => {
    expect(resolveSignature(base, { signature_mode: "custom", signature_data_uri: JPG })?.data_uri).toBe(JPG);
    expect(resolveSignature({ ...base, show_signature: false }, { signature_mode: "custom", signature_data_uri: JPG })?.data_uri).toBe(JPG);
    expect(resolveSignature(base, { signature_mode: "custom", signature_data_uri: null })).toBeNull();
  });
  it("never trusts a stored value that fails validation", () => {
    expect(resolveSignature({ ...base, signature_data_uri: "data:text/html;base64,PGI+" })).toBeNull();
  });
  it("clamps width and falls back to right alignment", () => {
    expect(resolveSignature({ ...base, signature_width_pt: 9999, signature_align: "x" })).toMatchObject({ width_pt: 200, align: "right" });
  });
});

describe("templates", () => {
  const sig = { data_uri: PNG, width_pt: 110, align: "left" as const };
  const withSig = <T extends { company: object }>(d: T) => ({ ...d, company: { ...d.company, signature: sig } });
  it("print the signature above the signatory line on invoices, quotations and proposals", () => {
    const inv = renderInvoiceHtml(withSig(sampleInvoice()));
    expect(inv).toContain(PNG);
    expect(inv.indexOf(PNG)).toBeLessThan(inv.indexOf("Authorised Signatory"));
    expect(renderQuotationHtml(withSig(sampleQuotation()))).toContain(PNG);
    const proposal = { kind: "proposal", number: null, status: "draft", date: "2026-11-01", title: "T", client: sampleQuotation().client, sections: [{ type: "acceptance", title: "Acceptance", body: "", images: [] }], commercial: null, company: { ...sampleQuotation().company, signature: sig } } as unknown as ProposalRender;
    expect(renderProposalHtml(proposal)).toContain(PNG);
  });
  it("print no image (and leave quotation layout alone) without a signature", () => {
    expect(renderInvoiceHtml(sampleInvoice())).not.toContain("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB");
    expect(renderQuotationHtml(sampleQuotation())).not.toContain('class="sig"');
  });
  it("refuse to embed an unsafe image", () => {
    const bad = { ...sig, data_uri: "data:image/png;base64,\"><script>x</script>" };
    expect(renderInvoiceHtml({ ...sampleInvoice(), company: { ...sampleInvoice().company, signature: bad } })).not.toContain("<script>x");
  });
});
