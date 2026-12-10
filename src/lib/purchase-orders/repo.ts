import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeSearch } from "@/lib/lead-filters";
import { isUuid } from "@/lib/ids";
import type { PoItemRow, PoRow } from "./build";
import type { PoStatus } from "./schemas";

export type PoListRow = {
  id: string; po_number: string; status: PoStatus; reference_number: string; po_date: string; project_name: string; vendor_name: string; client_company: string; grand_total: number | string; project_id: string | null;
};
const LIST_COLS = "id, po_number, status, reference_number, po_date, project_name, vendor_name, client_company, grand_total, project_id";
export const PO_PAGE_SIZE = 25;

export const PO_SORTS = ["date", "-date", "total", "-total"] as const;
const SORT_COL = { date: "po_date", total: "grand_total" } as const;

export async function listPurchaseOrders(supabase: SupabaseClient, p: { q: string; status: string; page: number; sort?: string }) {
  let q = supabase.from("purchase_orders").select(LIST_COLS, { count: "exact" });
  const s = sanitizeSearch(p.q);
  if (s) q = q.or(["po_number", "reference_number", "project_name", "vendor_name", "client_company"].map((c) => `${c}.ilike.%${s}%`).join(","));
  if (p.status) q = q.eq("status", p.status);
  const from = (p.page - 1) * PO_PAGE_SIZE;
  const key = (p.sort ?? "").replace(/^-/, "") as keyof typeof SORT_COL;
  const ordered = SORT_COL[key] ? q.order(SORT_COL[key], { ascending: !p.sort!.startsWith("-") }) : q;
  const { data, count, error } = await ordered.order("created_at", { ascending: false }).range(from, from + PO_PAGE_SIZE - 1);
  if (error) throw new Error(setupMessage(error));
  return { rows: (data ?? []) as unknown as PoListRow[], total: count ?? 0 };
}

/** Counts and value per status for the dashboard cards (all orders, ignoring the list filters). */
export async function poStats(supabase: SupabaseClient) {
  const { data, error } = await supabase.from("purchase_orders").select("status, grand_total").limit(10000);
  if (error) throw new Error(setupMessage(error));
  const by: Record<string, number> = {};
  let value = 0;
  for (const r of (data ?? []) as { status: string; grand_total: number | string }[]) {
    by[r.status] = (by[r.status] ?? 0) + 1;
    if (r.status !== "cancelled") value += Number(r.grand_total);
  }
  return { total: data?.length ?? 0, by, value };
}

export async function getPoFull(supabase: SupabaseClient, id: string): Promise<{ row: PoRow & Record<string, unknown>; items: PoItemRow[] } | null> {
  if (!isUuid(id)) return null;
  const { data: row } = await supabase.from("purchase_orders").select("*").eq("id", id).maybeSingle();
  if (!row) return null;
  const { data: items } = await supabase.from("purchase_order_items").select("description, notes, unit, qty, rate, discount_type, discount_value").eq("purchase_order_id", id).order("position");
  return { row: row as PoRow & Record<string, unknown>, items: (items ?? []) as PoItemRow[] };
}

export async function getStatusHistory(supabase: SupabaseClient, id: string) {
  const { data } = await supabase.from("purchase_order_status_history").select("id, from_status, to_status, changed_at, who:profiles(full_name)").eq("purchase_order_id", id).order("changed_at", { ascending: false });
  return (data ?? []) as unknown as { id: string; from_status: string | null; to_status: PoStatus; changed_at: string; who: { full_name: string } | null }[];
}

export async function listPosForProject(supabase: SupabaseClient, projectId: string) {
  if (!isUuid(projectId)) return [];
  const { data } = await supabase.from("purchase_orders").select(LIST_COLS).eq("project_id", projectId).order("created_at", { ascending: false }).limit(100);
  return (data ?? []) as unknown as PoListRow[];
}

export type PoPickers = {
  vendors: { id: string; name: string; gstin: string; phone: string; email: string }[];
  projects: { id: string; name: string; location: string; start_date: string | null; company_id: string | null; lead_id: string | null }[];
  companies: { id: string; name: string; address: string; contact_id: string | null; contact_name: string; email: string; phone: string }[];
};

/** Dropdown data for the PO form: existing vendors, projects and CRM companies (with their first contact), so nothing is re-typed or duplicated. */
export async function getPoPickers(supabase: SupabaseClient): Promise<PoPickers> {
  const [v, p, c, ct] = await Promise.all([
    supabase.from("vendors").select("id, name, gstin, phone, email").is("deleted_at", null).order("name").limit(500),
    supabase.from("projects").select("id, name, location, start_date, company_id, lead_id").is("deleted_at", null).order("created_at", { ascending: false }).limit(300),
    supabase.from("companies").select("id, name, address").is("archived_at", null).order("name").limit(500),
    supabase.from("contacts").select("id, company_id, full_name, email, phone").is("archived_at", null).not("company_id", "is", null).order("created_at").limit(2000),
  ]);
  const first = new Map<string, { id: string; full_name: string; email: string | null; phone: string | null }>();
  for (const x of (ct.data ?? []) as { id: string; company_id: string; full_name: string; email: string | null; phone: string | null }[]) if (!first.has(x.company_id)) first.set(x.company_id, x);
  return {
    vendors: (v.data ?? []) as PoPickers["vendors"],
    projects: (p.data ?? []) as PoPickers["projects"],
    companies: ((c.data ?? []) as { id: string; name: string; address: string | null }[]).map((co) => {
      const k = first.get(co.id);
      return { id: co.id, name: co.name, address: co.address ?? "", contact_id: k?.id ?? null, contact_name: k?.full_name ?? "", email: k?.email ?? "", phone: k?.phone ?? "" };
    }),
  };
}

export const setupMessage = (e: { message: string }) =>
  /purchase_order|does not exist|schema cache/i.test(e.message)
    ? "Purchase Orders need a database update. Run supabase/migrations/20261206000001_purchase_orders.sql and supabase/migrations/20261207000001_purchase_order_numbering.sql in the Supabase SQL editor."
    : `Could not load purchase orders: ${e.message}`;
