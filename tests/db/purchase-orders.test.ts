import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADMIN_ID, OUTSIDER_ID, asUser, createDb } from "./helpers";

let db: PGlite;
const q = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.query<T>(sql, params).then((r) => r.rows);
const payload = (over: Record<string, unknown> = {}) => ({
  po_date: "2026-12-08", vendor_name: "Star Fabricators", client_company: "Acme", config: {}, grand_total: 2000, subtotal: 2000,
  items: [{ description: "Backdrop", unit: "nos", qty: "2", rate: "1000", amount: 2000 }], ...over,
});
const save = (p: Record<string, unknown>) => q<{ id: string }>(`select public.save_purchase_order($1::jsonb) as id`, [JSON.stringify(p)]).then((r) => r[0].id);

beforeAll(async () => { db = await createDb(); });

describe("purchase order database rules", () => {
  it("numbers orders NAFA-PO-YY-nnn starting at 013, saves the lines and records the first status", async () => {
    await asUser(db, ADMIN_ID, async () => {
      const [seqBefore] = await q<{ next_number: number }>(`select next_number from document_sequences where doc_type = 'purchase_order'`);
      expect(seqBefore.next_number).toBe(13);

      const id = await save(payload());
      const [po] = await q<{ po_number: string; status: string }>(`select po_number, status from purchase_orders where id = $1`, [id]);
      expect(po.po_number).toMatch(/^NAFA-PO-\d{2}-013$/);
      expect(po.status).toBe("draft");
      expect((await q(`select 1 from purchase_order_items where purchase_order_id = $1`, [id])).length).toBe(1);
      expect((await q(`select to_status from purchase_order_status_history where purchase_order_id = $1`, [id]))[0]).toMatchObject({ to_status: "draft" });

      const [seqAfter] = await q<{ next_number: number }>(`select next_number from document_sequences where doc_type = 'purchase_order'`);
      expect(seqAfter.next_number).toBe(14);
    });
  });

  it("lets admins advance the PO sequence in document_sequences and blocks winding it back", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await expect(q(`update document_sequences set next_number = 2 where doc_type = 'purchase_order'`)).rejects.toThrow(/SEQUENCE_CANNOT_DECREASE/);
      await q(`update document_sequences set next_number = 20 where doc_type = 'purchase_order'`);
      const id = await save(payload());
      const [po] = await q<{ po_number: string }>(`select po_number from purchase_orders where id = $1`, [id]);
      expect(po.po_number).toMatch(/^NAFA-PO-\d{2}-020$/);
    });
  });

  it("replaces the lines on edit and keeps the number", async () => {
    await asUser(db, ADMIN_ID, async () => {
      const id = await save(payload());
      const before = (await q<{ po_number: string }>(`select po_number from purchase_orders where id = $1`, [id]))[0].po_number;
      await save(payload({ id, items: [{ description: "A", qty: "1", rate: "5", amount: 5 }, { description: "B", qty: "1", rate: "6", amount: 6 }] }));
      expect((await q(`select 1 from purchase_order_items where purchase_order_id = $1`, [id])).length).toBe(2);
      expect((await q<{ po_number: string }>(`select po_number from purchase_orders where id = $1`, [id]))[0].po_number).toBe(before);
      await expect(q(`update purchase_orders set po_number = 'X' where id = $1`, [id])).rejects.toThrow(/NUMBER_IMMUTABLE/);
    });
  });

  it("logs every status change, and a closed order can no longer be edited", async () => {
    await asUser(db, ADMIN_ID, async () => {
      const id = await save(payload());
      await q(`update purchase_orders set status = 'sent' where id = $1`, [id]);
      await q(`update purchase_orders set status = 'completed' where id = $1`, [id]);
      const h = await q<{ from_status: string | null; to_status: string }>(`select from_status, to_status from purchase_order_status_history where purchase_order_id = $1 order by changed_at, to_status`, [id]);
      expect(h.map((x) => x.to_status).sort()).toEqual(["completed", "draft", "sent"]);
      await expect(save(payload({ id }))).rejects.toThrow(/NOT_EDITABLE/);
    });
  });

  it("deletes drafts only", async () => {
    await asUser(db, ADMIN_ID, async () => {
      const draft = await save(payload());
      const sent = await save(payload());
      await q(`update purchase_orders set status = 'sent' where id = $1`, [sent]);
      expect((await q(`delete from purchase_orders where id = $1 returning id`, [draft])).length).toBe(1);
      expect((await q(`delete from purchase_orders where id = $1 returning id`, [sent])).length).toBe(0);
    });
  });

  it("keeps people without team access out", async () => {
    await asUser(db, OUTSIDER_ID, async () => {
      await expect(save(payload())).rejects.toThrow(/NOT_AUTHORISED/);
      expect((await q(`select 1 from purchase_orders`)).length).toBe(0);
    });
  });
});
