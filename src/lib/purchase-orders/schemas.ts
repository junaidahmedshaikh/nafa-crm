import { z } from "zod";
import { optDate, optEmail, optText, optUuid, reqText } from "@/lib/validation/common";
import { configSchema, itemSchema, reqDate } from "@/lib/documents/schemas";

export const PO_STATUSES = ["draft", "pending_approval", "approved", "sent", "acknowledged", "in_progress", "completed", "cancelled"] as const;
export type PoStatus = (typeof PO_STATUSES)[number];
export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  draft: "Draft", pending_approval: "Pending approval", approved: "Approved", sent: "Sent", acknowledged: "Acknowledged", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled",
};
export const PO_STATUS_TONE: Record<PoStatus, "neutral" | "info" | "accent" | "success" | "warning" | "danger"> = {
  draft: "neutral", pending_approval: "warning", approved: "accent", sent: "info", acknowledged: "info", in_progress: "accent", completed: "success", cancelled: "danger",
};
/** Completed and cancelled orders are closed: they can no longer be edited or have their status changed. */
export const isClosed = (s: string) => s === "completed" || s === "cancelled";

export const poInputSchema = z.object({
  reference_number: optText(100),
  po_date: reqDate("PO date"),
  delivery_date: optDate,
  valid_until: optDate,
  project_name: optText(200),
  project_id: optUuid,
  lead_id: optUuid,
  company_id: optUuid,
  contact_id: optUuid,
  vendor_id: optUuid,
  vendor_name: reqText("Vendor name", 200),
  vendor_contact: optText(200),
  vendor_address: optText(500),
  vendor_email: optEmail,
  vendor_phone: optText(40),
  vendor_gstin: optText(20),
  client_name: optText(200),
  client_company: reqText("Client company", 200),
  client_address: optText(500),
  client_email: optEmail,
  client_phone: optText(40),
  client_gstin: optText(20),
  config: configSchema,
  items: z.array(itemSchema).min(1, "Add at least one item").max(200),
  payment_terms: optText(3000),
  delivery_terms: optText(3000),
  scope_of_work: optText(5000),
  additional_requirements: optText(3000),
  cancellation_terms: optText(3000),
  notes: optText(3000),
});
export type PoInput = z.output<typeof poInputSchema>;
export type PoFormValues = z.input<typeof poInputSchema>;
