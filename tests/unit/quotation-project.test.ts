import { describe, expect, it } from "vitest";
import { prefillFromQuotation } from "@/lib/finance/event";

describe("project from an accepted quotation", () => {
  it("carries the client, event and ex-GST value", () => {
    expect(prefillFromQuotation({ id: "q1", event_name: "Launch", event_type: "Corporate", event_location: "Mumbai", event_date_text: "15–17 Feb 2027", company_id: "c1", lead_id: "l1", grand_total: "118000", cgst: "9000", sgst: "9000", igst: 0 }))
      .toMatchObject({ name: "Launch", category: "Corporate", location: "Mumbai", start_date: "2027-02-15", end_date: "2027-02-17", company_id: "c1", lead_id: "l1", quotation_id: "q1", approved_value: "100000" });
  });
});
