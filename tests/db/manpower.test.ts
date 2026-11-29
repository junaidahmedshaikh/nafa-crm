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

  it("keeps up to 8 extra photos per person, only real images, deletes with the person, and hides them from outsiders", async () => {
    const jpg = "data:image/jpeg;base64,/9j/4AAQ";
    await asUser(db, ADMIN_ID, async () => {
      for (let i = 0; i < 8; i++) await q(`insert into manpower_photos (person_id, position, data_uri) values ($1, $2, $3)`, [person2, i, jpg]);
      await expect(q(`insert into manpower_photos (person_id, data_uri) values ($1, $2)`, [person2, jpg])).rejects.toThrow(/TOO_MANY_PHOTOS/);
      await expect(q(`insert into manpower_photos (person_id, data_uri) values ($1, $2)`, [person, "data:text/html;base64,PGI+"])).rejects.toThrow(/manpower_photos_data_uri_check|violates check/i);
      const [first] = await q<{ id: string }>(`select id from manpower_photos where person_id = $1 limit 1`, [person2]);
      await q(`delete from manpower_photos where id = $1`, [first.id]);
      expect(await q(`select id from manpower_photos where person_id = $1`, [person2])).toHaveLength(7);
    });
    await asUser(db, OUTSIDER_ID, async () => {
      expect(await q(`select id from manpower_photos`)).toHaveLength(0);
      await expect(q(`insert into manpower_photos (person_id, data_uri) values ($1, $2)`, [person, jpg])).rejects.toThrow(/row-level security/i);
    });
  });

  it("accepts volunteers as a category and still rejects unknown ones", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await q(`insert into manpower_people (full_name, mobile, category) values ('Vera Volunteer', '9000000001', 'volunteer')`);
      await expect(q(`insert into manpower_people (full_name, mobile, category) values ('X', '9000000002', 'wizard')`)).rejects.toThrow(/manpower_people_categor/);
    });
  });

  it("registration: new categories, approved by default for existing people, and only managers change verification / active / admin notes", async () => {
    await asUser(db, ADMIN_ID, async () => {
      await q(`insert into manpower_people (full_name, mobile, category) values ('Bea Brand', '9000000010', 'brand_ambassador')`);
      await q(`insert into manpower_people (full_name, mobile, category) values ('Cy Crew', '9000000011', 'production_crew')`);
      const [p] = await q<{ verification_status: string; is_active: boolean; source: string }>(`select verification_status, is_active, source from manpower_people where mobile = '9000000010'`);
      expect(p).toEqual({ verification_status: "approved", is_active: true, source: "admin" });
      await expect(q(`insert into manpower_people (full_name, mobile, verification_status) values ('Bad', '9000000012', 'maybe')`)).rejects.toThrow(/verification_status/);
      await q(`update manpower_people set verification_status = 'rejected', is_active = false, notes = 'duplicate of MP-1' where mobile = '9000000010'`);
    });
    await asUser(db, PM_ID, async () => {
      await expect(q(`update manpower_people set verification_status = 'rejected' where mobile = '9000000011'`)).rejects.toThrow(/NOT_AUTHORISED/);
      await expect(q(`update manpower_people set is_active = false where mobile = '9000000011'`)).rejects.toThrow(/NOT_AUTHORISED/);
      await expect(q(`update manpower_people set notes = 'x' where mobile = '9000000011'`)).rejects.toThrow(/NOT_AUTHORISED/);
      await q(`update manpower_people set city = 'Pune' where mobile = '9000000011'`); // ordinary edits are still allowed
    });
  });

  it("registration: documents are private (ID proofs managers only), experience is read-only outside managers", async () => {
    // Written by the public form with the service role (modelled here as the database owner).
    const [pid] = await q<{ id: string }>(`select id from manpower_people where mobile = '9000000011'`);
    await q(`insert into manpower_documents (person_id, kind, storage_path, filename) values ($1::uuid, 'resume', $1::text || '/resume.pdf', 'cv.pdf'), ($1::uuid, 'id_proof', $1::text || '/id.jpg', 'id.jpg')`, [pid.id]);
    await q(`insert into manpower_experience (person_id, event_name, role) values ($1, 'Auto Expo', 'Hostess')`, [pid.id]);
    await asUser(db, ADMIN_ID, async () => {
      expect((await q<{ kind: string }>(`select kind from manpower_documents order by kind`)).map((r) => r.kind)).toEqual(["id_proof", "resume"]);
      await q(`insert into manpower_experience (person_id, event_name) values ($1, 'Another')`, [pid.id]);
    });
    await asUser(db, PM_ID, async () => {
      expect((await q<{ kind: string }>(`select kind from manpower_documents`)).map((r) => r.kind)).toEqual(["resume"]); // no ID proof
      expect(await q(`select id from manpower_experience`)).toHaveLength(2);
      await expect(q(`insert into manpower_experience (person_id, event_name) values ($1, 'x')`, [pid.id])).rejects.toThrow(/row-level security/i);
      await expect(q(`insert into manpower_documents (person_id, kind, storage_path) values ($1, 'resume', 'x')`, [pid.id])).rejects.toThrow(/permission denied|row-level security/i);
      expect((await db.query(`delete from manpower_documents`)).affectedRows).toBe(0);
    });
    await asUser(db, OUTSIDER_ID, async () => {
      expect(await q(`select id from manpower_documents`)).toHaveLength(0);
      expect(await q(`select id from manpower_experience`)).toHaveLength(0);
    });
    await asUser(db, null, async () => {
      await expect(q(`select id from manpower_documents`)).rejects.toThrow(/permission denied/i);
    });
  });

  it("work categories: existing people get their category as a list, the list mirrors into the single category, and bad values are refused", async () => {
    await asUser(db, ADMIN_ID, async () => {
      const [old] = await q<{ categories: string[]; category: string }>(`select category, categories from manpower_people where id = $1`, [person]);
      expect(old.categories).toEqual([old.category]); // backfilled
      await q(`insert into manpower_people (full_name, mobile, category, categories) values ('Multi', '9000000020', 'other', array['usher','model','hostess'])`);
      expect(await q(`select category, categories from manpower_people where mobile = '9000000020'`)).toEqual([{ category: "usher", categories: ["usher", "model", "hostess"] }]);
      await q(`insert into manpower_people (full_name, mobile, category) values ('Solo', '9000000021', 'backstage_crew')`);
      expect(await q(`select category, categories from manpower_people where mobile = '9000000021'`)).toEqual([{ category: "backstage_crew", categories: ["backstage_crew"] }]);
      await q(`update manpower_people set category = 'event_coordinator' where mobile = '9000000021'`); // only the single column changed: it replaces the list
      expect(await q(`select categories from manpower_people where mobile = '9000000021'`)).toEqual([{ categories: ["event_coordinator"] }]);
      await q(`update manpower_people set categories = array['hospitality_staff','usher'] where mobile = '9000000021'`);
      expect(await q(`select category from manpower_people where mobile = '9000000021'`)).toEqual([{ category: "hospitality_staff" }]);
      expect(await q(`select full_name from manpower_people where categories @> array['model']::text[]`)).toEqual([{ full_name: "Multi" }]); // filter by one category
      await expect(q(`insert into manpower_people (full_name, mobile, category, categories) values ('Bad', '9000000022', 'usher', array['usher','wizard'])`)).rejects.toThrow(/manpower_people_categories_chk/);
    });
  });
});
