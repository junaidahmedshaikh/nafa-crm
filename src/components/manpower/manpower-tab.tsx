import Link from "next/link";
import { Download, FileSpreadsheet } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { StatCard } from "@/components/finance/bits";
import { AddManpowerButton } from "@/components/manpower/add-manpower";
import { AssignmentActions, type PaymentVM, type RowVM } from "@/components/manpower/assignment-actions";
import { AttendancePanel, type AttRecord, type AttRowVM, type DaySummary } from "@/components/manpower/attendance-panel";
import { ManpowerPlanForm } from "@/components/manpower/plan-form";
import { PersonAvatar } from "@/components/manpower/person-avatar";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, CardHeader, DataTable, EmptyState, Td, Th } from "@/components/ui/layout";
import { FilterForm } from "@/components/shared/filter-form";
import { formatDate } from "@/lib/datetime";
import { todayIST } from "@/lib/documents/repo";
import { formatINR } from "@/lib/format";
import {
  ACTIVE_STATUSES, ASSIGNMENT_STATUSES, ASSIGNMENT_STATUS_LABELS, ATTENDANCE_LABELS, CATEGORIES, CATEGORY_LABELS, PAY_STATUS_LABELS, TURNED_UP, eachDate, paidTotals, payable, paymentPosition,
  shiftLabel, summarizeProject, type AttendanceStatus,
} from "@/lib/manpower/calc";
import { PAYMENT_METHOD_LABELS } from "@/lib/manpower/schemas";
import { getProjectManpower, personCode, type AssignmentRow, type AttendanceRow, type PaymentRow } from "@/lib/manpower/repo";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const VIEWS = [["assignments", "Assignments"], ["attendance", "Shifts & attendance"], ["payments", "Payments"]] as const;
type View = (typeof VIEWS)[number][0];
const STATUS_TONE = { pending: "warning", confirmed: "success", declined: "danger", replaced: "neutral", removed: "neutral" } as const;
const PAY_TONE = { pending: "warning", partial: "info", paid: "success" } as const;

/** The project's Manpower tab: dashboard, assignment table, shifts & attendance, and project-wise payments. All data comes from the central Manpower tables. */
export async function ManpowerTab({
  supabase, projectId, sp, canManage, canWrite,
}: { supabase: SupabaseClient; projectId: string; sp: Record<string, string | string[] | undefined>; canManage: boolean; canWrite: boolean }) {
  // A problem here (for example a missing database update) must not take the whole project page down: show it, with the reason, in place.
  let data: Awaited<ReturnType<typeof getProjectManpower>>;
  try {
    data = await getProjectManpower(supabase, projectId);
  } catch (e) {
    console.error("[manpower tab]", e);
    return <Card><EmptyState title="Manpower could not be loaded" description={e instanceof Error && /^Manpower|^Could not load manpower/.test(e.message) ? e.message : "Something went wrong while loading this project's manpower. Reload the page; if it keeps happening, the Manpower database update may be missing."} /></Card>;
  }
  if (!data) return <EmptyState title="Project not found" />;
  const { project, assignments, attendance, payments } = data;
  const today = todayIST();
  const base = `/projects/${projectId}`;
  const reqView = one(sp.mv) as View;
  const view: View = VIEWS.some(([v]) => v === reqView) && (reqView !== "payments" || canManage) ? reqView : "assignments";

  const summary = summarizeProject({
    required: project.manpower_required, budget: project.manpower_budget, today, assignments,
    attendance: attendance, payments: payments.map((p) => ({ ...p, kind: p.kind })),
  });
  const attBy = new Map<string, typeof attendance>();
  for (const r of attendance) attBy.set(r.assignment_id, [...(attBy.get(r.assignment_id) ?? []), r]);
  const payBy = new Map<string, typeof payments>();
  for (const p of payments) payBy.set(p.assignment_id, [...(payBy.get(p.assignment_id) ?? []), p]);

  const vm = (a: (typeof assignments)[number]): RowVM => {
    const earned = payable(a.daily_rate, attBy.get(a.id) ?? []);
    const pos = paymentPosition(earned, paidTotals(payBy.get(a.id) ?? []).paid);
    return {
      id: a.id, personId: a.person_id, name: a.person?.full_name ?? "Unknown", role: a.role, status: a.status, daily_rate: Number(a.daily_rate), start_date: a.start_date, end_date: a.end_date,
      shift_start: a.shift_start, shift_end: a.shift_end, reporting_location: a.reporting_location, reporting_time: a.reporting_time, instructions: a.instructions,
      payable: pos.payable, paid: pos.paid, balance: pos.balance,
    };
  };

  const short = Math.max(0, summary.required - summary.assigned);
  const over = summary.budget > 0 && summary.expenses > summary.budget;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Manpower sections" className="flex gap-1 rounded-lg border border-border bg-surface p-1">
          {VIEWS.filter(([v]) => v !== "payments" || canManage).map(([v, label]) => (
            <Link key={v} href={v === "assignments" ? `${base}?tab=manpower` : `${base}?tab=manpower&mv=${v}`} aria-current={view === v ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === v ? "bg-surface-muted text-foreground" : "text-muted hover:text-foreground"}`}>{label}</Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {assignments.length > 0 && <LinkButton href={`/api/projects/${projectId}/deployment-sheet`} variant="outline" target="_blank"><Download className="h-4 w-4" aria-hidden />Deployment sheet</LinkButton>}
          {canManage && assignments.length > 0 && <LinkButton href={`/api/projects/${projectId}/manpower-payments`} variant="outline"><FileSpreadsheet className="h-4 w-4" aria-hidden />Payment report</LinkButton>}
          {canWrite && <AddManpowerButton projectId={projectId} defaults={{ start: project.start_date, end: project.end_date, location: project.location }} />}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Manpower required" value={String(summary.required)} hint={summary.required ? (short ? `${short} still to assign` : "Fully staffed") : "Set the target below"} tone={short > 0 ? "bad" : "neutral"} />
        <StatCard label="Assigned" value={String(summary.assigned)} />
        <StatCard label="Confirmed" value={String(summary.confirmed)} tone={summary.confirmed > 0 && summary.confirmed === summary.assigned ? "good" : "neutral"} />
        <StatCard label="Pending confirmation" value={String(summary.pending)} tone={summary.pending > 0 ? "bad" : "neutral"} />
        <StatCard label="Replacement required" value={String(summary.replacementRequired)} tone={summary.replacementRequired > 0 ? "bad" : "neutral"} hint="Declined or absent today" />
        <StatCard label="Present today" value={String(summary.presentToday)} tone={summary.presentToday > 0 ? "good" : "neutral"} />
        <StatCard label="Absent today" value={String(summary.absentToday)} tone={summary.absentToday > 0 ? "bad" : "neutral"} />
        {canManage && <>
          <StatCard label="Manpower budget" value={formatINR(summary.budget)} hint={summary.budget ? `${Math.round((summary.expenses / summary.budget) * 100)}% used` : "Not set"} />
          <StatCard label="Manpower expenses" value={formatINR(summary.expenses)} hint="Rate × attendance" tone={over ? "bad" : "neutral"} />
          <StatCard label="Pending payments" value={formatINR(summary.pendingPayments)} hint={`Paid ${formatINR(summary.paid)}`} tone={summary.pendingPayments > 0 ? "bad" : "neutral"} />
        </>}
      </div>

      {canManage && (
        <Card><CardHeader title="Manpower plan" /><div className="p-5"><ManpowerPlanForm projectId={projectId} required={project.manpower_required} budget={Number(project.manpower_budget)} /></div></Card>
      )}

      {view === "assignments" && <AssignmentsView sp={sp} base={base} assignments={assignments} vm={vm} attBy={attBy} payBy={payBy} today={today} canWrite={canWrite} canManage={canManage} projectId={projectId} />}

      {view === "attendance" && (() => {
        const active = assignments.filter((a) => ACTIVE_STATUSES.includes(a.status));
        const rows: AttRowVM[] = active.map((a) => ({ id: a.id, name: a.person?.full_name ?? "Unknown", role: a.role, start_date: a.start_date, end_date: a.end_date, shift_start: a.shift_start, shift_end: a.shift_end, reporting_time: a.reporting_time }));
        const records: Record<string, Record<string, AttRecord>> = {};
        for (const r of attendance) (records[r.assignment_id] ??= {})[r.work_date] = { status: r.status, check_in: r.check_in, check_out: r.check_out };
        const dates = rows.length ? eachDate(rows.reduce((m, r) => (r.start_date < m ? r.start_date : m), rows[0].start_date), rows.reduce((m, r) => (r.end_date > m ? r.end_date : m), rows[0].end_date)).slice(0, 120) : [];
        const days: DaySummary[] = dates.map((date) => {
          const sch = rows.filter((r) => r.start_date <= date && r.end_date >= date);
          const st = sch.map((r) => records[r.id]?.[date]?.status);
          const n = (s: AttendanceStatus) => st.filter((x) => x === s).length;
          return { date, scheduled: sch.length, present: n("present"), late: n("late"), half_day: n("half_day"), absent: n("absent"), unmarked: st.filter((x) => !x).length };
        });
        return rows.length === 0
          ? <Card><EmptyState title="No one to schedule yet" description="Add manpower to this project to build the daily deployment schedule." /></Card>
          : <AttendancePanel projectId={projectId} rows={rows} records={records} today={today} minDate={dates[0]} maxDate={dates[dates.length - 1]} canWrite={canWrite} summary={days} />;
      })()}

      {view === "payments" && canManage && <PaymentsView assignments={assignments} vm={vm} payments={payments} projectId={projectId} />}
    </div>
  );
}

function AssignmentsView({ sp, base, assignments, vm, attBy, payBy, today, canWrite, canManage, projectId }: {
  sp: Record<string, string | string[] | undefined>; base: string; assignments: AssignmentRow[];
  vm: (a: AssignmentRow) => RowVM; attBy: Map<string, AttendanceRow[]>; payBy: Map<string, PaymentRow[]>; today: string; canWrite: boolean; canManage: boolean; projectId: string;
}) {
  const f = { q: one(sp.q).trim().toLowerCase(), category: one(sp.category), status: one(sp.status), date: one(sp.date) };
  const rows = assignments.filter((a) =>
    (!f.q || `${a.person?.full_name ?? ""} ${a.person?.mobile ?? ""} ${a.person ? personCode(a.person.code) : ""} ${a.role}`.toLowerCase().includes(f.q)) &&
    (!f.category || a.person?.category === f.category) &&
    (!f.status ? a.status !== "removed" || one(sp.status) === "removed" : a.status === f.status) &&
    (!f.date || (a.start_date <= f.date && a.end_date >= f.date)));
  return (
    <Card>
      <CardHeader title={`Assigned manpower (${rows.length})`} />
      <FilterForm basePath={base} className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
        <input type="hidden" name="tab" value="manpower" />
        <Input aria-label="Search name, mobile, ID or role" name="q" placeholder="Search name, mobile, ID, role" defaultValue={one(sp.q)} className="w-56" />
        <Select aria-label="Category" name="category" defaultValue={f.category} className="w-40"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>
        <Select aria-label="Assignment status" name="status" defaultValue={f.status} className="w-40"><option value="">Active &amp; closed</option>{ASSIGNMENT_STATUSES.map((s) => <option key={s} value={s}>{ASSIGNMENT_STATUS_LABELS[s]}</option>)}</Select>
        <Input aria-label="Working on date" type="date" name="date" defaultValue={f.date} className="w-40" />
      </FilterForm>
      {rows.length === 0 ? (
        <EmptyState title={assignments.length ? "No one matches these filters" : "No manpower assigned yet"} description={assignments.length ? undefined : "Use “Add Manpower” to pick people from the central database."} />
      ) : (
        <DataTable>
          <thead><tr><Th>Name</Th><Th>Category / Role</Th><Th>Date</Th><Th>Shift</Th>{canWrite && <Th className="text-right">Daily rate</Th>}<Th>Status</Th><Th>Attendance</Th>{canManage && <Th>Payment</Th>}<Th><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>
            {rows.map((a) => {
              const r = vm(a);
              const marks = attBy.get(a.id) ?? [];
              const todays = marks.find((m) => m.work_date === today)?.status;
              const covers = a.start_date <= today && a.end_date >= today;
              const pay = paymentPosition(r.payable, r.paid);
              return (
                <tr key={a.id} className={a.status === "removed" || a.status === "replaced" ? "opacity-60" : ""}>
                  <Td><Link href={`/manpower/${a.person_id}`} className="flex items-center gap-3"><PersonAvatar src={a.person?.photo_thumb_uri} name={r.name} size={36} /><span><span className="font-medium hover:underline">{r.name}</span><span className="block text-xs text-muted">{a.person ? `${personCode(a.person.code)} · ${a.person.mobile}` : ""}</span></span></Link></Td>
                  <Td>{a.person ? CATEGORY_LABELS[a.person.category] : "—"}<span className="block text-xs text-muted">{a.role}</span></Td>
                  <Td className="whitespace-nowrap">{a.start_date === a.end_date ? formatDate(a.start_date) : `${formatDate(a.start_date)} – ${formatDate(a.end_date)}`}</Td>
                  <Td className="whitespace-nowrap">{shiftLabel(a.shift_start, a.shift_end)}</Td>
                  {canWrite && <Td className="text-right tabular-nums">{formatINR(a.daily_rate, { exact: true })}</Td>}
                  <Td><Badge tone={STATUS_TONE[a.status]}>{ASSIGNMENT_STATUS_LABELS[a.status]}</Badge></Td>
                  <Td>{todays ? <Badge tone={TURNED_UP.has(todays) ? "success" : "danger"}>{ATTENDANCE_LABELS[todays]}</Badge> : covers && ACTIVE_STATUSES.includes(a.status) ? <span className="text-xs text-muted">Not marked today</span> : <span className="text-xs text-muted">{marks.length} day{marks.length === 1 ? "" : "s"} marked</span>}</Td>
                  {canManage && <Td><Badge tone={PAY_TONE[pay.status]}>{PAY_STATUS_LABELS[pay.status]}</Badge><span className="block text-xs text-muted tabular-nums">{formatINR(r.paid)} / {formatINR(r.payable)}</span></Td>}
                  <Td className="text-right"><AssignmentActions row={r} projectId={projectId} canWrite={canWrite} canMoney={canManage} payments={(payBy.get(a.id) ?? []).map((p): PaymentVM => ({ ...p, amount: Number(p.amount) }))} /></Td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
    </Card>
  );
}

function PaymentsView({ assignments, vm, payments, projectId }: { assignments: AssignmentRow[]; vm: (a: AssignmentRow) => RowVM; payments: PaymentRow[]; projectId: string }) {
  const rows = assignments.map((a) => ({ a, r: vm(a) })).filter(({ a, r }) => a.status !== "removed" || r.payable > 0 || r.paid > 0);
  const nameOf = new Map(assignments.map((a) => [a.id, a.person?.full_name ?? "Unknown"]));
  const advance = new Map(assignments.map((a) => [a.id, paidTotals(payments.filter((p) => p.assignment_id === a.id)).advance]));
  const tot = rows.reduce((t, { r, a }) => ({ payable: t.payable + r.payable, paid: t.paid + r.paid, advance: t.advance + (advance.get(a.id) ?? 0) }), { payable: 0, paid: 0, advance: 0 });
  const paidStaff = rows.filter(({ r }) => paymentPosition(r.payable, r.paid).status === "paid").length;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Project-wise manpower payments" action={<span className="text-xs text-muted">{paidStaff} paid · {rows.length - paidStaff} unpaid / part-paid</span>} />
        <DataTable>
          <thead><tr><Th>Name</Th><Th>Role</Th><Th className="text-right">Rate</Th><Th className="text-right">Payable</Th><Th className="text-right">Advance</Th><Th className="text-right">Paid (total)</Th><Th className="text-right">Balance</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>
            {rows.map(({ a, r }) => {
              const pos = paymentPosition(r.payable, r.paid);
              return (
                <tr key={a.id}>
                  <Td className="font-medium">{r.name}<span className="block text-xs font-normal text-muted">{ASSIGNMENT_STATUS_LABELS[a.status]}</span></Td><Td>{a.role}</Td>
                  <Td className="text-right tabular-nums">{formatINR(a.daily_rate, { exact: true })}</Td><Td className="text-right tabular-nums">{formatINR(r.payable, { exact: true })}</Td>
                  <Td className="text-right tabular-nums">{formatINR(advance.get(a.id) ?? 0, { exact: true })}</Td><Td className="text-right tabular-nums">{formatINR(r.paid, { exact: true })}</Td>
                  <Td className={`text-right tabular-nums ${pos.balance > 0 ? "text-danger" : ""}`}>{pos.balance < 0 ? `(${formatINR(-pos.balance, { exact: true })} advance held)` : formatINR(pos.balance, { exact: true })}</Td>
                  <Td><Badge tone={PAY_TONE[pos.status]}>{PAY_STATUS_LABELS[pos.status]}</Badge></Td>
                  <Td className="text-right"><AssignmentActions row={r} projectId={projectId} canWrite={false} canMoney payments={payments.filter((p) => p.assignment_id === a.id).map((p): PaymentVM => ({ ...p, amount: Number(p.amount) }))} /></Td>
                </tr>
              );
            })}
            <tr className="bg-surface-muted font-semibold">
              <Td colSpan={3}>Total manpower expense</Td><Td className="text-right tabular-nums">{formatINR(tot.payable, { exact: true })}</Td><Td className="text-right tabular-nums">{formatINR(tot.advance, { exact: true })}</Td>
              <Td className="text-right tabular-nums">{formatINR(tot.paid, { exact: true })}</Td><Td className="text-right tabular-nums">{formatINR(tot.payable - tot.paid, { exact: true })}</Td><Td colSpan={2}>{""}</Td>
            </tr>
          </tbody>
        </DataTable>
      </Card>
      <Card>
        <CardHeader title="Payment history" />
        {payments.length === 0 ? <p className="px-5 py-6 text-center text-sm text-muted">No payments recorded yet.</p> : (
          <DataTable>
            <thead><tr><Th>Date</Th><Th>Name</Th><Th>Type</Th><Th>Method</Th><Th>Reference</Th><Th className="text-right">Amount</Th></tr></thead>
            <tbody>
              {payments.slice(0, 100).map((p) => (
                <tr key={p.id} className={p.voided_at ? "text-muted line-through" : ""}>
                  <Td className="whitespace-nowrap">{formatDate(p.paid_on)}</Td><Td>{nameOf.get(p.assignment_id)}</Td><Td>{p.kind === "advance" ? "Advance" : "Payment"}</Td>
                  <Td>{PAYMENT_METHOD_LABELS[p.method as keyof typeof PAYMENT_METHOD_LABELS] ?? p.method}</Td><Td>{p.reference || "—"}{p.voided_at ? ` (void: ${p.voided_reason})` : ""}</Td>
                  <Td className="text-right tabular-nums">{formatINR(p.amount, { exact: true })}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Card>
    </div>
  );
}
