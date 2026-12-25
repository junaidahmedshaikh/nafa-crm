import { describe, expect, it } from "vitest";
import { fetchAll } from "@/lib/supabase/fetch-all";

const table = Array.from({ length: 2500 }, (_, i) => i);
const page = async (from: number, to: number) => ({ data: table.slice(from, Math.min(to + 1, from + 1000)), error: null });

describe("fetchAll", () => {
  it("reads past the 1,000-row response cap", async () => expect(await fetchAll(page)).toEqual(table));
  it("stops at the maximum", async () => expect(await fetchAll(page, 1500)).toHaveLength(1500));
  it("throws instead of returning a partial list", async () => {
    await expect(fetchAll(async () => ({ data: null, error: { message: "boom" } }))).rejects.toThrow("boom");
  });
});
