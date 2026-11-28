import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADMIN_ID, OUTSIDER_ID, asUser, createDb } from "./helpers";

let db: PGlite;
const PM_ID = "00000000-0000-0000-0000-0000000000d4"; // project manager on project A only
const q = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.query<T>(sql, params).then((r) => r.rows);
let projA = "", projB = "", person = "", person2 = "", asgA = "";

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${PM_ID}', 'pm@example.com');
    insert into public.profiles (id, full_name, role, finance_role) values ('${PM_ID}', 'PM', 'member', 'project_manager');
  `);
  await db.exec(`set session_replication_role = replica`);
  projA = (await q<{ id: string }>(`insert into projects (name) values ('Project A') returning id`))[0].id;
  projB = (await q<{ id: string }>(`insert into projects (name) values ('Project B') returning id`))[0].id;
  await q(`insert into project_team (project_id, user_id) values ($1, $2)`, [projA, PM_ID]);
  await db.exec(`set session_replication_role = origin`);
  await asUser(db, ADMIN_ID, async () => {
    person = (await q<{ id: string }>(`insert into manpower_people (full_name, mobile, category, default_daily_rate) values ('Asha', '9876543210', 'hostess', 700) returning id`))[0].id;
    person2 = (await q<{ id: string }>(`insert into manpower_people (full_name, mobile, category) values ('Ravi', '9123456780', 'promoter') returning id`))[0].id;
    asgA = (await q<{ id: string }>(
      `insert into manpower_assignments (project_id, person_id, role, daily_rate, start_date, end_date, shift_start, shift_end)
       values ($1, $2, 'Hostess', 700, '2026-12-01', '2026-12-03', '10:00', '19:00') returning id`, [projA, person])).at(0)!.id;
  });
});

describe("manpower database rules", () => {
  it("keeps one person per mobile number", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await expect(q(`insert into manpower_people (full_name, mobile) values ('Dup', '9876543210')`)).rejects.toThrow(/duplicate key|unique/i);
    });
  });

  it("puts a person on a project once at a time", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await expect(q(`insert into manpower_assignments (project_id, person_id, role, daily_rate, start_date, end_date) values ($1, $2, 'Hostess', 700, '2026-12-01', '2026-12-02')`, [projA, person])).rejects.toThrow(/duplicate key|unique/i);
    });
  });

  it("flags double booking across projects, but not clearly separate shifts or other days", async () => {
    await asUser(db, ADMIN_ID, async () => {
      const clash = await q(`select * from manpower_conflicts(array['${person}']::uuid[], '2026-12-02', '2026-12-04', '12:00', '20:00', null)`);
      expect(clash).toHaveLength(1);
      expect(clash[0]).toMatchObject({ project_name: "Project A" });
      expect(await q(`select * from manpower_conflicts(array['${person}']::uuid[], '2026-12-02', '2026-12-04', '19:00', '23:00', null)`)).toHaveLength(0); // starts when the other shift ends
      expect(await q(`select * from manpower_conflicts(array['${person}']::uuid[], '2026-12-10', '2026-12-11', null, null, null)`)).toHaveLength(0);
      expect(await q(`select * from manpower_conflicts(array['${person}']::uuid[], '2026-12-02', '2026-12-04', null, null, '${asgA}')`)).toHaveLength(0); // excluding itself
      expect(await q(`select * from manpower_conflicts(array['${person}']::uuid[], '2026-12-02', '2026-12-04', null, null, null)`)).toHaveLength(1); // unknown shift = clash
    });
    // A project manager still sees the clash on a project they are not part of (only name and dates are exposed).
    await asUser(db, PM_ID, async () => {
      expect(await q(`select * from manpower_conflicts(array['${person}']::uuid[], '2026-12-02', '2026-12-04', null, null, null)`)).toHaveLength(1);
    });
    await asUser(db, OUTSIDER_ID, async () => {
      await expect(q(`select * from manpower_conflicts(array['${person}']::uuid[], '2026-12-02', '2026-12-04', null, null, null)`)).rejects.toThrow(/NOT_AUTHORISED/);
    });
  });

  it("accepts attendance only inside the assignment dates and updates the same day instead of duplicating it", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await q(`insert into manpower_attendance (assignment_id, work_date, status, check_in) values ($1, '2026-12-01', 'present', '09:55')`, [asgA]);
      await q(`insert into manpower_attendance (assignment_id, work_date, status) values ($1, '2026-12-01', 'half_day') on conflict (assignment_id, work_date) do update set status = excluded.status`, [asgA]);
      expect((await q<{ status: string }>(`select status from manpower_attendance where assignment_id = $1`, [asgA]))).toEqual([{ status: "half_day" }]);
      await expect(q(`insert into manpower_attendance (assignment_id, work_date, status) values ($1, '2026-12-09', 'present')`, [asgA])).rejects.toThrow(/DATE_OUTSIDE_ASSIGNMENT/);
    });
  });

  it("never lets payments exceed what the assignment could be worth, and only allows voiding", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await q(`insert into manpower_payments (assignment_id, kind, amount) values ($1, 'advance', 500)`, [asgA]);
      await expect(q(`insert into manpower_payments (assignment_id, kind, amount) values ($1, 'payment', 1700)`, [asgA])).rejects.toThrow(/PAYMENT_EXCEEDS_ASSIGNMENT/); // cap 3 x 700 = 2100
      const [p] = await q<{ id: string }>(`select id from manpower_payments where assignment_id = $1`, [asgA]);
      await expect(q(`update manpower_payments set amount = 5 where id = $1`, [p.id])).rejects.toThrow(/PAYMENT_IMMUTABLE/);
      await q(`update manpower_payments set voided_at = now(), voided_reason = 'entered twice' where id = $1`, [p.id]);
      await q(`insert into manpower_payments (assignment_id, kind, amount) values ($1, 'payment', 1700)`, [asgA]); // voided money no longer counts
    });
  });

  it("limits who can see and change what", async () => {
    await asUser(db, PM_ID, async () => {
      expect(await q(`select id from manpower_assignments`)).toHaveLength(1); // project A only
      expect(await q(`select id from manpower_payments`)).toHaveLength(0); // money is for finance managers
      await expect(q(`insert into manpower_payments (assignment_id, amount) values ($1, 10)`, [asgA])).rejects.toThrow(/row-level security/i);
      await expect(q(`insert into manpower_assignments (project_id, person_id, role, daily_rate, start_date, end_date) values ($1, $2, 'x', 1, '2026-12-01', '2026-12-01')`, [projB, person2])).rejects.toThrow(/row-level security/i);
      await q(`insert into manpower_assignments (project_id, person_id, role, daily_rate, start_date, end_date) values ($1, $2, 'Promoter', 600, '2026-12-01', '2026-12-01')`, [projA, person2]);
      await expect(q(`update manpower_people set deleted_at = now() where id = $1`, [person2])).rejects.toThrow(/NOT_AUTHORISED/);
    });
    await asUser(db, OUTSIDER_ID, async () => {
      expect(await q(`select id from manpower_people`)).toHaveLength(0);
      expect(await q(`select id from manpower_assignments`)).toHaveLength(0);
    });
  });

  it("stores profile details and a photo, keeps old notes untouched, and rejects bad photos and heights", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await q(`update manpower_people set notes = 'legacy internal note' where id = $1`, [person]);
      await q(`update manpower_people set photo_data_uri = 'data:image/jpeg;base64,/9j/4AAQ', photo_thumb_uri = 'data:image/jpeg;base64,/9j/4AAQ', date_of_birth = '2000-06-15', height_cm = 168,
        education = 'B.Com', skills = 'MC, Sampling', description = 'd', work_experience = 'w', additional_info = 'a' where id = $1`, [person]);
      const [row] = await q<Record<string, unknown>>(`select notes, height_cm, description, photo_thumb_uri from manpower_people where id = $1`, [person]);
      expect(row).toMatchObject({ notes: "legacy internal note", height_cm: 168, description: "d" });
      await expect(q(`update manpower_people set photo_data_uri = 'data:image/gif;base64,R0lGOD' where id = $1`, [person])).rejects.toThrow(/manpower_people_profile_chk/);
      await expect(q(`update manpower_people set photo_data_uri = 'javascript:alert(1)' where id = $1`, [person])).rejects.toThrow(/manpower_people_profile_chk/);
      await expect(q(`update manpower_people set height_cm = 40 where id = $1`, [person])).rejects.toThrow(/manpower_people_profile_chk/);
    });
  });
});
