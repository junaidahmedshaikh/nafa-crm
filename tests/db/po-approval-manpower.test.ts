import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADMIN_ID, asUser, createDb } from "./helpers";

const MEMBER = "00000000-0000-0000-0000-0000000000e1";
const BOSS = "00000000-0000-0000-0000-0000000000e2";

let db: PGlite;
const q = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.query<T>(sql, params).then((r) => r.rows);
const one = async (sql: string, params: unknown[] = []) => (await q<Record<string, string>>(sql, params))[0];
const member = <T>(fn: () => Promise<T>) => asUser(db, MEMBER, fn);

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${MEMBER}','m@x'), ('${BOSS}','b@x');
    insert into public.profiles (id, full_name, role, finance_role) values ('${MEMBER}','Member','member','accounts'), ('${BOSS}','Boss','member','management');
  `);
});

const newPo = () => one(`select public.save_purchase_order($1::jsonb) as id`, [JSON.stringify({ vendor_name: "V", grand_total: 100, items: [{ description: "x", qty: 1, rate: 100 }] })]).then((r) => r.id);
const status = async (id: string) => (await one(`select status from purchase_orders where id = $1`, [id])).status;
const set = (id: string, s: string) => q(`update purchase_orders set status = $2 where id = $1`, [id, s]);

describe("purchase order approval", () => {
  it("lets only admin / management approve, including by skipping ahead or reopening a cancelled order", async () => {
    const id = await member(newPo);
    await member(async () => {
      await set(id, "pending_approval");
      for (const s of ["approved", "sent", "completed"]) await expect(set(id, s)).rejects.toThrow(/NOT_APPROVER/);
      await set(id, "cancelled");
      await expect(set(id, "approved")).rejects.toThrow(/NOT_APPROVER/);
    });
    for (const approver of [BOSS, ADMIN_ID]) {
      const po = await member(newPo);
      await asUser(db, approver, () => set(po, "approved"));
      await member(() => set(po, "sent"));
      expect(await status(po)).toBe("sent");
    }
  });

  it("sends an approved order back for approval when a member changes its amount", async () => {
    const id = await member(newPo);
    await asUser(db, BOSS, () => set(id, "approved"));
    await member(() => q(`update purchase_orders set grand_total = 999 where id = $1`, [id]));
    expect(await status(id)).toBe("pending_approval");
    expect(await q(`select 1 from purchase_order_status_history where purchase_order_id = $1 and to_status = 'pending_approval'`, [id])).toHaveLength(1);
  });
});

describe("project costs", () => {
  let project: string, category: string;
  beforeAll(async () => {
    project = (await one(`insert into projects (name, approved_value) values ('Show', 10000) returning id`)).id;
    category = (await one(`select id from expense_categories where name = 'Manpower & Staffing'`)).id;
  });

  it("counts earned manpower: full, half and late days, not absences", async () => {
    const person = (await one(`insert into manpower_people (full_name) values ('Asha') returning id`)).id;
    const a = (await one(`insert into manpower_assignments (project_id, person_id, role, daily_rate, start_date, end_date) values ($1, $2, 'Host', 1001, '2027-01-01', '2027-01-04') returning id`, [project, person])).id;
    await q(`insert into manpower_attendance (assignment_id, work_date, status) values ($1,'2027-01-01','present'), ($1,'2027-01-02','half_day'), ($1,'2027-01-03','absent'), ($1,'2027-01-04','late')`, [a]);
    await asUser(db, ADMIN_ID, async () => {
      expect(Number((await one(`select manpower_cost from project_finance_summary where project_id = $1`, [project])).manpower_cost)).toBe(2502.5);
      expect(Number((await one(`select actual from budget_status where project_id = $1 and category_id = $2`, [project, category])).actual)).toBe(2502.5);
    });
  });

  it("adds a purchase order to expenses only once", async () => {
    const po = await member(newPo);
    const add = () => q(`insert into expenses (project_id, category_id, title, rate, purchase_order_id) values ($1, $2, 'PO', 100, $3)`, [project, category, po]);
    await add();
    await expect(add()).rejects.toThrow(/expenses_purchase_order_uidx/);
  });
});
