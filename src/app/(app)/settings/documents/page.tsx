import { SignatureSettings } from "@/components/documents/signature-settings";
import { asAlign, clampWidth } from "@/lib/documents/signature";
import { companyStampDataUri } from "@/lib/documents/templates/base";
import { DocumentSettingsForm, NumberingForm, type SequenceRow } from "@/components/documents/document-settings-form";
import { emailConfigured } from "@/lib/documents/email";
import { PageHeader } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { getDocSettings, todayIST } from "@/lib/documents/repo";
import { editableTerms, termsToLines, TERMS_TYPES } from "@/lib/documents/invoice-terms";
import type { DocumentSettingsValues } from "@/lib/documents/schemas";

export const metadata = { title: "Document settings" };

export default async function DocumentSettingsPage() {
  const { supabase, profile } = await requireMember();
  const s = await getDocSettings();
  const { data: seq } = await supabase.from("document_sequences").select("doc_type, prefix, padding, next_number").order("doc_type");
  const order = ["quotation", "proposal", "invoice", "purchase_order"];
  const rows = ((seq ?? []) as SequenceRow[]).sort((a, b) => order.indexOf(a.doc_type) - order.indexOf(b.doc_type));

  const defaults: DocumentSettingsValues = {
    company_name: s.company_name, company_email: s.company_email, company_phone: s.company_phone, company_website: s.company_website,
    company_location: s.company_location, company_gstin: s.company_gstin ?? "", signatory_label: s.signatory_label,
    bank_account_holder: s.bank_account_holder, bank_name: s.bank_name, bank_account_number: s.bank_account_number, bank_ifsc: s.bank_ifsc, bank_upi_id: s.bank_upi_id,
    default_agency_fee_enabled: s.default_agency_fee_enabled, default_agency_fee_rate: String(s.default_agency_fee_rate),
    default_quotation_tax_mode: s.default_quotation_tax_mode, default_invoice_tax_mode: s.default_invoice_tax_mode, default_tax_rate: String(s.default_tax_rate),
    default_quotation_validity_days: String(s.default_quotation_validity_days), default_invoice_due_days: String(s.default_invoice_due_days),
    quotation_terms: s.quotation_terms, quotation_milestones: s.quotation_milestones.map((m) => ({ label: m.label, kind: m.kind, value: String(Number(m.value)), due_text: m.due_text ?? "" })),
    invoice_payment_terms: s.invoice_payment_terms, invoice_notes: s.invoice_notes, gst_declaration_enabled: s.gst_declaration_enabled, gst_declaration: s.gst_declaration,
  };
  // Terms are editable once the invoice-terms migration has run (the column then exists, even if still NULL = defaults).
  const termsReady = "invoice_terms_common" in s;
  if (termsReady) {
    const editable = editableTerms(s);
    Object.assign(defaults, { udyam_number: s.udyam_number ?? "", terms_common: termsToLines(editable.common) });
    for (const t of TERMS_TYPES) Object.assign(defaults, { [`terms_${t}`]: termsToLines(editable.byType[t]) });
  }
  const admin = profile.role === "admin";
  return (
    <>
      <PageHeader
        title="Document settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Documents" }]}
        description={`Company details, bank details, defaults, wording and numbering for quotations, proposals, invoices and purchase orders. Email delivery is ${emailConfigured() ? "configured" : "not configured (see README → Email)"}.`}
      />
      <div className="max-w-4xl space-y-8">
        <SignatureSettings
          ready={"signature_width_pt" in s} canEdit={admin} signatoryLabel={s.signatory_label}
          stampDataUri={companyStampDataUri()}
          initial={{ data_uri: s.signature_data_uri ?? null, width_pt: clampWidth(s.signature_width_pt), align: asAlign(s.signature_align), show: s.show_signature !== false }}
        />
        <DocumentSettingsForm defaults={defaults} canEdit={admin} termsReady={termsReady} />
        <NumberingForm rows={rows} canEdit={admin} yy={todayIST().slice(2, 4)} />
      </div>
    </>
  );
}
