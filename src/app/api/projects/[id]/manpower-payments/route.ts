import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { getFinanceAccess } from "@/lib/finance/repo";
import { ASSIGNMENT_STATUS_LABELS, paidTotals, payable, paymentPosition } from "@/lib/manpower/calc";
import { getProjectManpower, personCode } from "@/lib/manpower/repo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/projects/{id}/manpower-payments — CSV of every person's payable, advance, paid and balance. Finance managers only. */
export async function GET(_req: Request, { params }: RouteContext<"/api/projects/[id]/manpower-payments">) {
  const member = await getMember();
  if ("reason" in member) {
    const anon = member.reason === "anonymous";
    return NextResponse.json({ error: anon ? "Not signed in" : "Not authorised" }, { status: anon ? 401 : 403 });
  }
  const { id } = await params;
  const { supabase } = member.ctx;
  try {
    const access = await getFinanceAccess(supabase);
    if (!access.manage) return NextResponse.json({ error: "Only accounts and management can export manpower payments" }, { status: 403 });
    const data = await getProjectManpower(supabase, id);
    if (!data) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const rows = data.assignments.map((a) => {
      const att = data.attendance.filter((r) => r.assignment_id === a.id);
      const pay = paidTotals(data.payments.filter((p) => p.assignment_id === a.id));
      const earned = payable(a.daily_rate, att);
      const pos = paymentPosition(earned, pay.paid);
      return { a, att, pay, earned, pos };
    });
    const csv = toCsv(rows, [
      { header: "Manpower ID", value: (r) => (r.a.person ? personCode(r.a.person.code) : "") },
      { header: "Name", value: (r) => r.a.person?.full_name ?? "" },
      { header: "Mobile", value: (r) => r.a.person?.mobile ?? "" },
      { header: "Role", value: (r) => r.a.role },
      { header: "Assignment status", value: (r) => ASSIGNMENT_STATUS_LABELS[r.a.status] },
      { header: "From", value: (r) => r.a.start_date },
      { header: "To", value: (r) => r.a.end_date },
      { header: "Daily rate", value: (r) => Number(r.a.daily_rate).toFixed(2) },
      { header: "Days paid for", value: (r) => r.att.reduce((t, x) => t + (x.status === "half_day" ? 0.5 : x.status === "absent" ? 0 : 1), 0) },
      { header: "Payable", value: (r) => r.earned.toFixed(2) },
      { header: "Advance", value: (r) => r.pay.advance.toFixed(2) },
      { header: "Paid (total)", value: (r) => r.pay.paid.toFixed(2) },
      { header: "Balance", value: (r) => r.pos.balance.toFixed(2) },
      { header: "Payment status", value: (r) => r.pos.status },
    ]);
    const name = data.project.name.replace(/[^A-Za-z0-9]+/g, "").slice(0, 40) || "Project";
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="Manpower-payments-${name}.csv"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[manpower payments export]", e);
    return NextResponse.json({ error: "Could not export the payment report" }, { status: 500 });
  }
}
