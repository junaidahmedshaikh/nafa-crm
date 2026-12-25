"use server";

import { authorized } from "@/lib/auth";
import { calculateDocument, type CalcConfig } from "@/lib/documents/calc";
import { getDocSettings } from "@/lib/documents/repo";
import { renderHtml } from "@/lib/documents/render";
import { getFinanceAccess } from "@/lib/finance/repo";
import { fieldErrorsFrom } from "@/lib/validation/common";
import { poFromInput } from "@/lib/purchase-orders/build";
import { getPoFull } from "@/lib/purchase-orders/repo";
import { PO_STATUSES, isClosed, poInputSchema, type PoFormValues, type PoInput, type PoStatus } from "@/lib/purchase-orders/schemas";
import type { ActionResult } from "@/lib/types";
import { fail, friendlyDbError, isUuid, refresh } from "./util";

const DB_MESSAGES: Record<string, string> = {
  NOT_EDITABLE: "Completed or cancelled purchase orders can no longer be edited. Duplicate it to start a new one.",
  NOT_FOUND: "This purchase order no longer exists.",
  NOT_AUTHORISED: "You do not have permission to do that.",
  NOT_APPROVER: "Only an administrator or management can approve a purchase order.",
};
function dbMessage(error: { code?: string; message: string }): string {
  const code = /^[A-Z_]+/.exec(error.message)?.[0];
  if (code && DB_MESSAGES[code]) return DB_MESSAGES[code];
  if (/purchase_order|schema cache|does not exist/i.test(error.message)) return "Purchase Orders need a database update. Run supabase/migrations/20261206000001_purchase_orders.sql and supabase/migrations/20261207000001_purchase_order_numbering.sql in the Supabase SQL editor.";
  return friendlyDbError(error);
}

/** The payload for save_purchase_order. Every amount is calculated here from the lines; the browser's totals are never trusted. */
function payload(i: PoInput, id?: string) {
  const calc = calculateDocument(i.items.map((x) => ({ qty: x.qty, rate: x.rate, discount: x.discount })), i.config as CalcConfig);
  const s = (v: string | null) => v ?? "";
  return {
    id, reference_number: s(i.reference_number), po_date: i.po_date, delivery_date: i.delivery_date, valid_until: i.valid_until, project_name: s(i.project_name),
    project_id: i.project_id, lead_id: i.lead_id, company_id: i.company_id, contact_id: i.contact_id, vendor_id: i.vendor_id,
    vendor_name: i.vendor_name, vendor_contact: s(i.vendor_contact), vendor_address: s(i.vendor_address), vendor_email: s(i.vendor_email), vendor_phone: s(i.vendor_phone), vendor_gstin: s(i.vendor_gstin),
    client_name: s(i.client_name), client_company: i.client_company, client_address: s(i.client_address), client_email: s(i.client_email), client_phone: s(i.client_phone), client_gstin: s(i.client_gstin),
    config: i.config, subtotal: calc.subtotal, discount_total: calc.discount, taxable_value: calc.taxable_value, cgst: calc.cgst, sgst: calc.sgst, igst: calc.igst,
    other_charges: calc.other_charges, round_off: calc.round_off, grand_total: calc.grand_total,
    payment_terms: s(i.payment_terms), delivery_terms: s(i.delivery_terms), scope_of_work: s(i.scope_of_work), additional_requirements: s(i.additional_requirements),
    cancellation_terms: s(i.cancellation_terms), notes: s(i.notes),
    items: i.items.map((x, n) => ({
      description: x.description, notes: x.notes, unit: x.unit ?? "", qty: x.qty, rate: x.rate, discount_type: x.discount?.type ?? null, discount_value: x.discount?.value ?? null, amount: calc.lines[n].amount,
    })),
  };
}

const paths = (id?: string) => ["/purchase-orders", ...(id ? [`/purchase-orders/${id}`] : [])];

export async function savePurchaseOrder(values: PoFormValues, id?: string): Promise<ActionResult<{ id: string }>> {
  return authorized<{ id: string }>(async ({ supabase }) => {
    const parsed = poInputSchema.safeParse(values);
    if (!parsed.success) return fail("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error));
    if (id && !isUuid(id)) return fail("Purchase order not found.");
    const { data, error } = await supabase.rpc("save_purchase_order", { p: payload(parsed.data, id) });
    if (error) return fail(dbMessage(error));
    refresh(paths(data as string));
    if (parsed.data.project_id) refresh([`/projects/${parsed.data.project_id}`]);
    return { ok: true, data: { id: data as string } };
  });
}

/** A new draft with the same details, a fresh number and today's date. */
export async function duplicatePurchaseOrder(id: string): Promise<ActionResult<{ id: string }>> {
  return authorized<{ id: string }>(async ({ supabase }) => {
    const full = await getPoFull(supabase, id);
    if (!full) return fail("Purchase order not found.");
    const { poValuesFromRows } = await import("@/lib/purchase-orders/build");
    const parsed = poInputSchema.safeParse({ ...poValuesFromRows(full.row, full.items), po_date: new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) });
    if (!parsed.success) return fail("This purchase order could not be copied. Open it and save it first.");
    const { data, error } = await supabase.rpc("save_purchase_order", { p: payload(parsed.data) });
    if (error) return fail(dbMessage(error));
    refresh(paths());
    return { ok: true, data: { id: data as string } };
  });
}

export async function setPoStatus(id: string, status: string): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id) || !PO_STATUSES.includes(status as PoStatus)) return fail("Invalid status.");
    const { data: cur } = await supabase.from("purchase_orders").select("status, project_id").eq("id", id).maybeSingle();
    if (!cur) return fail("Purchase order not found.");
    if (isClosed(cur.status as string)) return fail(`A ${cur.status} purchase order cannot change status.`);
    if (cur.status === status) return { ok: true };
    const { error } = await supabase.from("purchase_orders").update({ status }).eq("id", id);
    if (error) return fail(dbMessage(error));
    refresh([...paths(id), ...(cur.project_id ? [`/projects/${cur.project_id}`] : [])]);
    return { ok: true };
  });
}

/** Records an approved purchase order as a project expense (finance managers only; once per order). */
export async function addPoToExpenses(id: string, categoryId: string, billNumber: string): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id) || !isUuid(categoryId)) return fail("Choose a category.");
    if (!(await getFinanceAccess(supabase)).manage) return fail("Only accounts, management or an administrator can add project expenses.");
    const full = await getPoFull(supabase, id);
    if (!full) return fail("Purchase order not found.");
    const po = full.row;
    const projectId = po.project_id as string | null;
    if (!projectId) return fail("Link this purchase order to a project first.");
    if (["draft", "pending_approval", "cancelled"].includes(po.status as string)) return fail("Only an approved purchase order can be added to expenses.");
    const gst = Math.round((Number(po.cgst) + Number(po.sgst) + Number(po.igst)) * 100) / 100;
    const { error } = await supabase.from("expenses").insert({
      project_id: projectId, category_id: categoryId, purchase_order_id: id, vendor_id: po.vendor_id, bill_number: billNumber.trim().slice(0, 100) || null,
      title: `${po.po_number} · ${po.vendor_name || "Vendor"}`.slice(0, 150), qty: 1, unit: "job", rate: Math.round((Number(po.grand_total) - gst) * 100) / 100, gst_amount: gst,
    });
    if (error) return fail(error.code === "23505" ? "This purchase order or bill number is already in the project's expenses." : friendlyDbError(error));
    refresh([...paths(id), `/projects/${projectId}`, "/finance", "/finance/vendors"]);
    return { ok: true };
  });
}

/** Only drafts can be deleted (the database enforces it too); anything else should be cancelled so the record is kept. */
export async function deletePurchaseOrder(id: string): Promise<ActionResult> {
  return authorized(async ({ supabase }) => {
    if (!isUuid(id)) return fail("Purchase order not found.");
    const { data, error } = await supabase.from("purchase_orders").delete().eq("id", id).eq("status", "draft").select("id");
    if (error) return fail(dbMessage(error));
    if (!data?.length) return fail("Only draft purchase orders can be deleted. Cancel it instead.");
    refresh(paths());
    return { ok: true };
  });
}

/** HTML preview of the unsaved form, rendered by the same template as the PDF. */
export async function previewPurchaseOrder(values: PoFormValues, number: string | null): Promise<ActionResult<{ html: string }>> {
  return authorized<{ html: string }>(async () => {
    const p = poInputSchema.safeParse(values);
    if (!p.success) return fail(`Complete the form to preview — ${p.error.issues[0].message}`);
    return { ok: true, data: { html: renderHtml(poFromInput(p.data, { number, status: "draft" }, await getDocSettings())) } };
  });
}
