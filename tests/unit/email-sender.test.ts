import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendEmailWithPdf } from "@/lib/documents/email";
import { addressDomain, bareAddress, explainProviderError, isFreeMailAddress, safeMarketingFrom } from "@/lib/email/sender";
import { formatFrom, sendMarketingEmail } from "@/lib/email/send";
import { sendAlertEmail } from "@/lib/notifications/email";

const GOOD = "NAFA Events <contact@nafaevents.in>";
const calls: { url: string; body: Record<string, unknown> }[] = [];
let reply: { status: number; body: Record<string, unknown> } = { status: 200, body: { id: "msg_1" } };

beforeEach(() => {
  calls.length = 0;
  reply = { status: 200, body: { id: "msg_1" } };
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("EMAIL_FROM", GOOD);
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("sender address helpers", () => {
  it("reads the address and domain, with or without a display name", () => {
    expect(bareAddress("NAFA Events <Contact@NafaEvents.in>")).toBe("contact@nafaevents.in");
    expect(addressDomain("junaid@gmail.com")).toBe("gmail.com");
    expect(addressDomain("")).toBe("");
  });
  it("recognises free-mail providers but not the business domain", () => {
    for (const a of ["x@gmail.com", "Name <x@Gmail.com>", "x@yahoo.in", "x@outlook.com", "x@hotmail.com"]) expect(isFreeMailAddress(a)).toBe(true);
    for (const a of ["contact@nafaevents.in", GOOD, "", "nodomain"]) expect(isFreeMailAddress(a)).toBe(false);
  });
  it("explains Resend's domain error in plain language and leaves other errors alone", () => {
    const e = explainProviderError("The gmail.com domain is not verified. Please, add and verify your domain on https://resend.com/domains", "x@gmail.com");
    expect(e).toContain("nafaevents.in");
    expect(e).toContain("EMAIL_FROM");
    expect(explainProviderError("Invalid `to` field.")).toBe("Invalid `to` field.");
  });
});

describe("document emails (quotations, invoices, proposals)", () => {
  const mail = { to: "client@example.com", subject: "Quotation", text: "Hello" };
  it("sends from the verified business address", async () => {
    const r = await sendEmailWithPdf(mail);
    expect(r).toEqual({ ok: true, providerId: "msg_1" });
    expect(calls).toHaveLength(1);
    expect(calls[0].body.from).toBe(GOOD);
  });
  it("refuses a gmail sender before calling the provider, with instructions", async () => {
    vi.stubEnv("EMAIL_FROM", "Junaid <someone@gmail.com>");
    const r = await sendEmailWithPdf(mail);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("gmail.com");
    expect(!r.ok && r.error).toContain("EMAIL_FROM");
    expect(!r.ok && r.error).toContain("nafaevents.in");
    expect(calls).toHaveLength(0);
  });
  it("turns the provider's domain error into something actionable", async () => {
    reply = { status: 403, body: { message: "The yourdomain.example domain is not verified. Please, add and verify your domain on https://resend.com/domains" } };
    const r = await sendEmailWithPdf(mail);
    expect(!r.ok && r.error).toContain("not verified");
    expect(!r.ok && r.error).toContain("verified domain");
  });
});

describe("marketing and campaign emails", () => {
  const base = { to: "lead@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi", idempotencyKey: "k1", unsubscribeUrl: "https://x/u" };
  it("leaves a business sender untouched", async () => {
    await sendMarketingEmail({ ...base, from: formatFrom("NAFA", "events@nafaevents.in"), replyTo: "me@gmail.com" });
    expect(calls[0].body).toMatchObject({ from: "NAFA <events@nafaevents.in>", reply_to: "me@gmail.com" });
  });
  it("replaces a gmail sender typed into Email Settings with the verified sender, and keeps replies going to that gmail", async () => {
    const r = await sendMarketingEmail({ ...base, from: formatFrom("Junaid at NAFA", "junaid@gmail.com") });
    expect(r.ok).toBe(true);
    expect(calls[0].body).toMatchObject({ from: "Junaid at NAFA <contact@nafaevents.in>", reply_to: "junaid@gmail.com" });
  });
  it("does not override a reply-to that was set on purpose", async () => {
    await sendMarketingEmail({ ...base, from: "junaid@gmail.com", replyTo: "sales@nafaevents.in" });
    expect(calls[0].body.reply_to).toBe("sales@nafaevents.in");
  });
  it("stops with a clear message when no business sender exists anywhere", async () => {
    vi.stubEnv("EMAIL_FROM", "junaid@gmail.com");
    const r = await sendMarketingEmail({ ...base, from: "junaid@gmail.com" });
    expect(!r.ok && r.error).toContain("nafaevents.in");
    expect(calls).toHaveLength(0);
    expect(safeMarketingFrom("a@gmail.com").ok).toBe(false);
  });
});

describe("alert emails", () => {
  it("send from the business address and refuse a gmail one", async () => {
    expect((await sendAlertEmail({ to: ["a@example.com"], subject: "s", text: "t" })).ok).toBe(true);
    expect(calls[0].body.from).toBe(GOOD);
    vi.stubEnv("EMAIL_FROM", "x@gmail.com");
    const r = await sendAlertEmail({ to: ["a@example.com"], subject: "s", text: "t" });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(1);
  });
});
