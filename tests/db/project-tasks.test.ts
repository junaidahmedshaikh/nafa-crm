import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADMIN_ID, OUTSIDER_ID, asUser, createDb } from "./helpers";

let db: PGlite;
const PM_ID = "00000000-0000-0000-0000-0000000000d4"; // project manager on project A only
const q = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.query<T>(sql, params).then((r) => r.rows);
let projA = "", projB = "";
const add = (project: string, title = "T") => q<{ id: string }>(`insert into project_tasks (project_id, title) values ($1, $2) returning id`, [project, title]).then((r) => r[0].id);

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${PM_ID}', 'pm@example.com');
    insert into public.profiles (id, full_name, role, finance_role) values ('${PM_ID}', 'PM', 'member', 'project_manager');
  `);
  await db.exec(`set session_replication_role = replica`);
  projA = (await q<{ id: string }>(`insert into projects (name) values ('A') returning id`))[0].id;
  projB = (await q<{ id: string }>(`insert into projects (name) values ('B') returning id`))[0].id;
  await q(`insert into project_team (project_id, user_id) values ($1, $2)`, [projA, PM_ID]);
  await db.exec(`set session_replication_role = origin`);
});

describe("project task database rules", () => {
  it("lets a team member work on their project only", async () => {
    let other = "";
    await asUser(db, ADMIN_ID, async () => { other = await add(projB); });
    await asUser(db, PM_ID, async () => {
      await add(projA);
      await expect(add(projB)).rejects.toThrow(/row-level security/);
      expect(await q(`select 1 from project_tasks where id = $1`, [other])).toHaveLength(0);
      expect(await q(`delete from project_tasks where id = $1 returning id`, [other])).toHaveLength(0);
    });
    await asUser(db, OUTSIDER_ID, async () => { await expect(add(projA)).rejects.toThrow(/row-level security/); });
  });

  it("stamps completion, and clears it when reopened", async () => {
    await asUser(db, PM_ID, async () => {
      const id = await add(projA);
      const stamp = async (status: string) => (await q<{ completed_at: string | null }>(`update project_tasks set status = $2 where id = $1 returning completed_at`, [id, status]))[0].completed_at;
      expect(await stamp("completed")).not.toBeNull();
      expect(await stamp("todo")).toBeNull();
    });
  });

  it("keeps groups, dependencies and tasks inside their own project", async () => {
    await asUser(db, ADMIN_ID, async () => {
      const a = await add(projA), b = await add(projB);
      const [g] = await q<{ id: string }>(`insert into project_task_groups (project_id, name) values ($1, 'G') returning id`, [projB]);
      await expect(q(`update project_tasks set group_id = $2 where id = $1`, [a, g.id])).rejects.toThrow(/WRONG_PROJECT/);
      await expect(q(`update project_tasks set depends_on_id = $2 where id = $1`, [a, b])).rejects.toThrow(/WRONG_PROJECT/);
      await expect(q(`update project_tasks set project_id = $2 where id = $1`, [a, projB])).rejects.toThrow(/PROJECT_IMMUTABLE/);
    });
  });

  it("applies the built-in Christmas checklist: 5 groups, 30 tasks", async () => {
    await asUser(db, PM_ID, async () => {
      const [t] = await q<{ id: string }>(`select id from task_templates where name = 'Christmas decoration project'`);
      expect((await q<{ n: number }>(`select apply_task_template($1, $2) as n`, [projA, t.id]))[0].n).toBe(30);
      expect(await q(`select 1 from project_task_groups where project_id = $1`, [projA])).toHaveLength(5);
      await expect(q(`select apply_task_template($1, $2)`, [projB, t.id])).rejects.toThrow(/row-level security/);
    });
  });

  it("shows task history to the project team without exposing the financial audit", async () => {
    await asUser(db, PM_ID, async () => {
      const rows = await q<{ table_name: string; actor: string | null }>(`select table_name, actor from finance_audit`);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.table_name.startsWith("project_task"))).toBe(true);
      expect(rows.some((r) => r.actor === PM_ID)).toBe(true);
    });
  });
});
