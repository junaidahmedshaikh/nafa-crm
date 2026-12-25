import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { buildSetupSql } from "../../scripts/build-setup-sql";

describe("supabase/setup-all.sql", () => {
  const sql = fs.readFileSync("supabase/setup-all.sql", "utf8").replace(/\r\n/g, "\n");

  it("matches the migrations (run `npm run build:setup-sql`)", () => expect(sql).toBe(buildSetupSql()));

  // One exec = one transaction, which is how the Supabase SQL editor runs a pasted script.
  it("applies in one go to an empty database", async () => {
    const db = new PGlite();
    await db.exec(`
      create role anon nologin; create role authenticated nologin; create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      grant usage on schema public, auth to anon, authenticated;
    `);
    await db.exec(sql);
    expect((await db.query("select to_regclass('public.purchase_orders') as t")).rows).toEqual([{ t: "purchase_orders" }]);
  });
});
