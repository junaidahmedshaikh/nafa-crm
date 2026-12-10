import { describe, expect, it } from "vitest";
import type { DocSettings } from "@/lib/documents/build";
import { renderHtml, pdfFileName } from "@/lib/documents/render";
import { assemblePo, poFromInput, newPoValues, poValuesFromRows } from "@/lib/purchase-orders/build";
import { isClosed, poInputSchema, type PoFormValues } from "@/lib/purchase-orders/schemas";

const settings = {
  company_name: "NAFA Events & Activations", company_email: "contact@nafaevents.in", company_phone: "+91 81695 12822", company_website: "https://www.nafaevents.in/",
  company_location: "Mumbai", company_gstin: null, signatory_label: "For NAFA Events & Activations",
} as DocSettings;

const form = (patch: Partial<PoFormValues> = {}): PoFormValues => ({
  ...newPoValues("2026-12-08"), vendor_name: "Star Fabricators", client_company: "Acme Ltd",
  items: [{ catalogue_id: "", description: "Stage backdrop", notes: "", hsn_sac: "", unit: "nos", qty: "2", rate: "1,000", discount: { type: "", value: "" } }],
  ...patch,
});
const build = (patch?: Partial<PoFormValues>) => poFromInput(poInputSchema.parse(form(patch)), { number: "NAFA-PO-26-001", status: "draft" }, settings);

describe("purchase order money", () => {
  it("adds no GST unless one is chosen", () => {
    const d = build();
    expect(d.calc.grand_total).toBe(2000);
    expect(d.calc.tax_total).toBe(0);
  });
  it("adds CGST + SGST or IGST at the chosen rate", () => {
    expect(build({ config: { ...newPoValues("x").config, tax: { mode: "cgst_sgst", rate: "18" } } }).calc.grand_total).toBe(2360);
    expect(build({ config: { ...newPoValues("x").config, tax: { mode: "igst", rate: "5" } } }).calc.grand_total).toBe(2100);
  });
  it("applies a discount and a non-taxable extra charge", () => {
    const d = build({ config: { ...newPoValues("x").config, discount: { type: "percent", value: "10" }, other_charges: [{ label: "Freight", amount: "100", taxable: false }] } });
    expect(d.calc.grand_total).toBe(1900); // 2000 − 10% + 100
  });
});

describe("purchase order document", () => {
  it("prints the PO sections, the unit column and the vendor", () => {
    const html = renderHtml(build({ delivery_date: "2026-12-20", payment_terms: "50% advance", reference_number: "CL-77" }));
    for (const t of ["PURCHASE ORDER", "NAFA-PO-26-001", "Vendor / Supplier", "Star Fabricators", "Bill To / Client", "Acme Ltd", "Quantity", "Unit", "Payment Terms", "50% advance", "CL-77", "Authorized Signatory", "Company stamp"]) {
      expect(html).toContain(t);
    }
    expect(html).toContain("data:image/png;base64,");
    expect(html).not.toContain("Scope of Work"); // empty sections are left out
    expect(html).toContain("Two Thousand");       // amount in words
  });
  it("names the file after the number and client", () => {
    expect(pdfFileName(build())).toBe("NAFA-PO-26-001-AcmeLtd.pdf");
  });
});

describe("purchase order form rules", () => {
  it("needs a vendor, a client company and at least one item", () => {
    expect(poInputSchema.safeParse(form({ vendor_name: "" })).success).toBe(false);
    expect(poInputSchema.safeParse(form({ client_company: "" })).success).toBe(false);
    expect(poInputSchema.safeParse(form({ items: [] })).success).toBe(false);
    expect(poInputSchema.safeParse(form()).success).toBe(true);
  });
  it("round-trips a saved row back into form values", () => {
    const v = poValuesFromRows(
      { po_date: "2026-12-08", delivery_date: null, valid_until: null, config: {}, vendor_name: "V", client_company: "C" } as never,
      [{ description: "x", notes: null, unit: "days", qty: "3.000", rate: "10.00", discount_type: null, discount_value: null }],
    );
    expect(v.items[0]).toMatchObject({ unit: "days", qty: "3", rate: "10" });
    expect(v.config.tax.mode).toBe("none");
  });
  it("treats completed and cancelled orders as closed", () => {
    expect(isClosed("completed") && isClosed("cancelled") && !isClosed("sent")).toBe(true);
  });
});

describe("purchase order signature and stamp", () => {
  const signed = { ...settings, signature_data_uri: "data:image/png;base64,iVBORw0KGgoAAAA=", show_signature: true } as DocSettings;
  const doc = (choice: Record<string, unknown> = {}) => renderHtml(assemblePo({ ...poInputSchema.parse(form()), ...choice } as never, { number: "N", status: "draft" }, signed));

  it("prints both by default", () => {
    expect(doc()).toContain('alt="Company stamp"');
    expect(doc()).toContain('alt="Authorised signature"');
  });
  it("lets an order drop either one", () => {
    expect(doc({ show_stamp: false })).not.toContain('alt="Company stamp"');
    expect(doc({ signature_mode: "off" })).not.toContain('alt="Authorised signature"');
  });
});
