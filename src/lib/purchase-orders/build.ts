import { calculateDocument, type CalcConfig } from "@/lib/documents/calc";
import { settingsToCompany, type DocSettings, type SignatureOverride } from "@/lib/documents/build";
import { parseStoredConfig } from "@/lib/documents/schemas";
import { amountInWords } from "@/lib/documents/words";
import type { DocItem, PurchaseOrderRender } from "@/lib/documents/types";
import type { DiscountSpec } from "@/lib/documents/calc";
import type { PoFormValues, PoInput } from "./schemas";

type Item = { description: string; notes?: string | null; unit?: string | null; qty: string | number; rate: string | number; discount?: DiscountSpec };
type Like = SignatureOverride & {
  show_stamp?: boolean | null;
  reference_number?: string | null; po_date: string; delivery_date: string | null; valid_until: string | null; project_name?: string | null;
  vendor_name?: string | null; vendor_contact?: string | null; vendor_address?: string | null; vendor_email?: string | null; vendor_phone?: string | null; vendor_gstin?: string | null;
  client_name?: string | null; client_company?: string | null; client_address?: string | null; client_email?: string | null; client_phone?: string | null; client_gstin?: string | null;
  config: CalcConfig; items: Item[];
  payment_terms?: string | null; delivery_terms?: string | null; scope_of_work?: string | null; additional_requirements?: string | null; cancellation_terms?: string | null; notes?: string | null;
};

export function assemblePo(d: Like, meta: { number: string | null; status: string }, s: DocSettings): PurchaseOrderRender {
  const calc = calculateDocument(d.items.map((i) => ({ qty: i.qty, rate: i.rate, discount: i.discount ?? null })), d.config);
  const t = (v?: string | null) => v ?? "";
  return {
    kind: "purchase_order", stamp: d.show_stamp !== false, number: meta.number, status: meta.status, date: d.po_date, reference: t(d.reference_number), project_name: t(d.project_name),
    delivery_date: d.delivery_date, valid_until: d.valid_until,
    vendor: { name: t(d.vendor_name), contact_person: t(d.vendor_contact), address: t(d.vendor_address), email: t(d.vendor_email), phone: t(d.vendor_phone), gstin: t(d.vendor_gstin) },
    client: { client_name: t(d.client_name), company: t(d.client_company), address: t(d.client_address), email: t(d.client_email), phone: t(d.client_phone), gstin: t(d.client_gstin), contact_person: t(d.client_name) },
    items: d.items.map((i): DocItem => ({
      description: i.description, notes: i.notes ?? null, unit: i.unit ?? null, qty: i.qty, rate: i.rate, discount_type: i.discount?.type ?? null, discount_value: i.discount?.value ?? null,
    })),
    config: d.config, calc, amount_in_words: amountInWords(calc.grand_total),
    terms: { payment: t(d.payment_terms), delivery: t(d.delivery_terms), scope: t(d.scope_of_work), additional: t(d.additional_requirements), cancellation: t(d.cancellation_terms), notes: t(d.notes) },
    company: settingsToCompany(s, d),
  };
}

export const poFromInput = (i: PoInput, meta: { number: string | null; status: string }, s: DocSettings) => assemblePo({ ...i, config: i.config as CalcConfig }, meta, s);

export type PoRow = Omit<Like, "items" | "config"> & {
  id: string; po_number: string; status: string; project_id: string | null; lead_id: string | null; company_id: string | null; contact_id: string | null; vendor_id: string | null;
  config: unknown; grand_total: number | string; sent_at: string | null; sent_to: string | null; created_at: string; updated_at: string;
};
export type PoItemRow = { description: string; notes: string | null; unit: string; qty: number | string; rate: number | string; discount_type: "percent" | "fixed" | null; discount_value: number | string | null };

const dbItem = (i: PoItemRow): Item => ({
  description: i.description, notes: i.notes, unit: i.unit, qty: i.qty, rate: i.rate,
  discount: i.discount_type && i.discount_value != null && Number(i.discount_value) > 0 ? { type: i.discount_type, value: i.discount_value } : null,
});
export const poFromRows = (r: PoRow, items: PoItemRow[], s: DocSettings) =>
  assemblePo({ ...r, config: parseStoredConfig(r.config), items: items.map(dbItem) }, { number: r.po_number, status: r.status }, s);

/** Form values for editing / duplicating a saved PO. */
export function poValuesFromRows(r: PoRow & Record<string, unknown>, items: PoItemRow[]): PoFormValues {
  const t = (k: string) => String(r[k] ?? "");
  const c = parseStoredConfig(r.config);
  return {
    reference_number: t("reference_number"), po_date: r.po_date, delivery_date: r.delivery_date ?? "", valid_until: r.valid_until ?? "", project_name: t("project_name"),
    project_id: t("project_id"), lead_id: t("lead_id"), company_id: t("company_id"), contact_id: t("contact_id"), vendor_id: t("vendor_id"),
    vendor_name: t("vendor_name"), vendor_contact: t("vendor_contact"), vendor_address: t("vendor_address"), vendor_email: t("vendor_email"), vendor_phone: t("vendor_phone"), vendor_gstin: t("vendor_gstin"),
    client_name: t("client_name"), client_company: t("client_company"), client_address: t("client_address"), client_email: t("client_email"), client_phone: t("client_phone"), client_gstin: t("client_gstin"),
    config: {
      discount: c.discount ? { type: c.discount.type, value: String(c.discount.value) } : { type: "", value: "" },
      agency_fee: { enabled: false, rate: "0", base: "after_discount" }, tax: { mode: c.tax.mode, rate: String(c.tax.rate) },
      other_charges: c.other_charges.map((o) => ({ label: o.label, amount: String(o.amount), taxable: o.taxable })), round_to_rupee: c.round_to_rupee,
    },
    items: items.map((i) => ({
      catalogue_id: "", description: i.description, notes: i.notes ?? "", hsn_sac: "", unit: i.unit ?? "", qty: String(Number(i.qty)), rate: String(Number(i.rate)),
      discount: i.discount_type && i.discount_value != null ? { type: i.discount_type, value: String(Number(i.discount_value)) } : { type: "", value: "" },
    })),
    payment_terms: t("payment_terms"), delivery_terms: t("delivery_terms"), scope_of_work: t("scope_of_work"), additional_requirements: t("additional_requirements"),
    cancellation_terms: t("cancellation_terms"), notes: t("notes"),
  };
}

export function newPoValues(today: string): PoFormValues {
  return {
    reference_number: "", po_date: today, delivery_date: "", valid_until: "", project_name: "", project_id: "", lead_id: "", company_id: "", contact_id: "", vendor_id: "",
    vendor_name: "", vendor_contact: "", vendor_address: "", vendor_email: "", vendor_phone: "", vendor_gstin: "",
    client_name: "", client_company: "", client_address: "", client_email: "", client_phone: "", client_gstin: "",
    // GST is never added on its own: tax stays "none" until someone chooses it.
    config: { discount: { type: "", value: "" }, agency_fee: { enabled: false, rate: "0", base: "after_discount" }, tax: { mode: "none", rate: "18" }, other_charges: [], round_to_rupee: false },
    items: [], payment_terms: "", delivery_terms: "", scope_of_work: "", additional_requirements: "", cancellation_terms: "", notes: "",
  };
}
