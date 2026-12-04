"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { PersonPicker } from "@/components/manpower/person-picker";
import {
  changeShift, markAttendance, recordManpowerPayment, removeAssignment, replaceAssignment, setAssignmentStatus, updateAssignment, voidManpowerPayment,
} from "@/lib/actions/manpower";
import { ATTENDANCE, ATTENDANCE_LABELS, type AttendanceStatus, type AssignmentStatus } from "@/lib/manpower/calc";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/manpower/schemas";
import { formatDate } from "@/lib/datetime";
import { formatINR } from "@/lib/format";

export type RowVM = {
  id: string; personId: string; name: string; role: string; status: AssignmentStatus; daily_rate: number; start_date: string; end_date: string;
  shift_start: string | null; shift_end: string | null; reporting_location: string; reporting_time: string | null; instructions: string;
  payable: number; paid: number; balance: number;
};
export type PaymentVM = { id: string; kind: "advance" | "payment"; amount: number; paid_on: string; method: string; reference: string; voided_at: string | null; voided_reason: string | null };

const today = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");
type Dlg = null | "edit" | "shift" | "attendance" | "replace" | "payment" | "remove";

export function AssignmentActions({ row, projectId, canWrite, canMoney, payments }: { row: RowVM; projectId: string; canWrite: boolean; canMoney: boolean; payments: PaymentVM[] }) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const open = row.status === "pending" || row.status === "confirmed";

  useEffect(() => {
    if (!menu) return;
    const down = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [menu]);

  const go = (d: Dlg) => { setMenu(false); setDlg(d); };
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, after?: () => void) =>
    start(async () => { const r = await fn(); if (r.ok) { toast.success(ok); after?.(); router.refresh(); } else toast.error(r.error ?? "Something went wrong"); });
  const item = "block w-full px-3 py-1.5 text-left text-xs font-medium hover:bg-surface-muted";

  return (
    <div className="relative inline-flex items-center gap-1 text-left" ref={box}>
      {canMoney && <Button size="sm" aria-label={`Add payment for ${row.name}`} onClick={() => go("payment")}><Wallet className="h-4 w-4" aria-hidden />Add payment</Button>}
      <Button size="icon" variant="ghost" aria-label={`Actions for ${row.name}`} aria-expanded={menu} onClick={() => setMenu((m) => !m)}><MoreHorizontal className="h-4 w-4" /></Button>
      {menu && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-48 overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-lg">
          <Link role="menuitem" href={`/manpower/${row.personId}`} className={item}>View profile</Link>
          {canWrite && open && <>
            <button role="menuitem" className={item} onClick={() => go("edit")}>Edit assignment</button>
            <button role="menuitem" className={item} onClick={() => go("shift")}>Change shift</button>
            <button role="menuitem" className={item} onClick={() => go("attendance")}>Mark attendance</button>
            {row.status === "pending" && <button role="menuitem" className={item} onClick={() => { setMenu(false); run(() => setAssignmentStatus(row.id, "confirmed"), "Confirmed"); }}>Mark confirmed</button>}
            {row.status === "confirmed" && <button role="menuitem" className={item} onClick={() => { setMenu(false); run(() => setAssignmentStatus(row.id, "pending"), "Set back to pending"); }}>Mark pending</button>}
            <button role="menuitem" className={item} onClick={() => { setMenu(false); run(() => setAssignmentStatus(row.id, "declined"), "Marked as declined"); }}>Mark declined</button>
            <button role="menuitem" className={item} onClick={() => go("replace")}>Replace staff</button>
          </>}
          {canMoney && <button role="menuitem" className={item} onClick={() => go("payment")}>Add / view payments</button>}
          {canWrite && (open || row.status === "declined") && <button role="menuitem" className={`${item} text-danger`} onClick={() => go("remove")}>Remove assignment</button>}
        </div>
      )}

      {dlg === "edit" && <EditDialog row={row} onClose={() => setDlg(null)} />}
      {dlg === "shift" && <ShiftDialog row={row} onClose={() => setDlg(null)} />}
      {dlg === "attendance" && <SingleAttendanceDialog row={row} projectId={projectId} onClose={() => setDlg(null)} />}
      {dlg === "replace" && <ReplaceDialog row={row} onClose={() => setDlg(null)} />}
      {dlg === "payment" && <PaymentDialog row={row} payments={payments} onClose={() => setDlg(null)} />}
      <ConfirmDialog
        open={dlg === "remove"} onClose={() => setDlg(null)} pending={pending} confirmLabel="Remove"
        title={`Remove ${row.name}?`} description="They are taken off this project but stay in the Manpower database. Attendance and payments already recorded are kept on their profile."
        onConfirm={() => run(() => removeAssignment(row.id), "Assignment removed", () => setDlg(null))}
      />
    </div>
  );
}

function ConflictBox({ text, onForce, onBack, pending }: { text: string; onForce: () => void; onBack: () => void; pending: boolean }) {
  return (
    <div role="alert" className="rounded-md border border-danger/40 bg-danger-soft p-3 text-sm">
      <p className="font-semibold text-danger">Double-booking warning</p>
      <p className="mt-1">{text}.</p>
      <div className="mt-2 flex gap-2"><Button size="sm" variant="danger-outline" loading={pending} onClick={onForce}>Continue anyway</Button><Button size="sm" onClick={onBack}>Go back</Button></div>
    </div>
  );
}

function EditDialog({ row, onClose }: { row: RowVM; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [form, setForm] = useState<HTMLFormElement | null>(null);
  function submit(allow: boolean) {
    if (!form) return;
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    start(async () => {
      const r = await updateAssignment(row.id, { ...v, allow_double_booking: allow } as never);
      if (r.ok) { toast.success("Assignment updated"); onClose(); router.refresh(); }
      else if (r.code === "CONFLICT") setConflict(r.error);
      else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
    });
  }
  return (
    <Modal open onClose={onClose} title={`Edit assignment — ${row.name}`} className="max-w-2xl">
      <form ref={setForm} noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(false); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Role" required error={errors.role}>{(p) => <Input {...p} name="role" defaultValue={row.role} />}</Field>
          <Field label="Daily payment (₹)" required error={errors.daily_rate}>{(p) => <Input {...p} name="daily_rate" inputMode="decimal" defaultValue={String(row.daily_rate)} />}</Field>
          <Field label="Working from" required error={errors.start_date}>{(p) => <Input {...p} type="date" name="start_date" defaultValue={row.start_date} />}</Field>
          <Field label="Working to" required error={errors.end_date}>{(p) => <Input {...p} type="date" name="end_date" defaultValue={row.end_date} />}</Field>
          <Field label="Shift start" error={errors.shift_start}>{(p) => <Input {...p} type="time" name="shift_start" defaultValue={hhmm(row.shift_start)} />}</Field>
          <Field label="Shift end" error={errors.shift_end}>{(p) => <Input {...p} type="time" name="shift_end" defaultValue={hhmm(row.shift_end)} />}</Field>
          <Field label="Reporting location" error={errors.reporting_location}>{(p) => <Input {...p} name="reporting_location" defaultValue={row.reporting_location} />}</Field>
          <Field label="Reporting time" error={errors.reporting_time}>{(p) => <Input {...p} type="time" name="reporting_time" defaultValue={hhmm(row.reporting_time)} />}</Field>
          <Field label="Special instructions" className="sm:col-span-2" error={errors.instructions}>{(p) => <Textarea {...p} name="instructions" rows={2} defaultValue={row.instructions} />}</Field>
        </div>
        {conflict && <ConflictBox text={conflict} pending={pending} onForce={() => submit(true)} onBack={() => setConflict(null)} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={pending}>Save changes</Button></div>
      </form>
    </Modal>
  );
}

function ShiftDialog({ row, onClose }: { row: RowVM; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [form, setForm] = useState<HTMLFormElement | null>(null);
  function submit(allow: boolean) {
    if (!form) return;
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    start(async () => {
      const r = await changeShift(row.id, { shift_start: v.shift_start, shift_end: v.shift_end, reporting_time: v.reporting_time, reporting_location: v.reporting_location, allow_double_booking: allow });
      if (r.ok) { toast.success("Shift updated"); onClose(); router.refresh(); }
      else if (r.code === "CONFLICT") setConflict(r.error);
      else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
    });
  }
  return (
    <Modal open onClose={onClose} title={`Change shift — ${row.name}`}>
      <form ref={setForm} noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(false); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Shift start" error={errors.shift_start}>{(p) => <Input {...p} type="time" name="shift_start" defaultValue={hhmm(row.shift_start)} />}</Field>
          <Field label="Shift end" error={errors.shift_end}>{(p) => <Input {...p} type="time" name="shift_end" defaultValue={hhmm(row.shift_end)} />}</Field>
          <Field label="Reporting time" error={errors.reporting_time}>{(p) => <Input {...p} type="time" name="reporting_time" defaultValue={hhmm(row.reporting_time)} />}</Field>
          <Field label="Reporting location" error={errors.reporting_location}>{(p) => <Input {...p} name="reporting_location" defaultValue={row.reporting_location} />}</Field>
        </div>
        {conflict && <ConflictBox text={conflict} pending={pending} onForce={() => submit(true)} onBack={() => setConflict(null)} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={pending}>Save shift</Button></div>
      </form>
    </Modal>
  );
}

function SingleAttendanceDialog({ row, projectId, onClose }: { row: RowVM; projectId: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const t = today();
  const day = t < row.start_date ? row.start_date : t > row.end_date ? row.end_date : t;
  return (
    <Modal open onClose={onClose} title={`Mark attendance — ${row.name}`} description={`${formatDate(row.start_date)} to ${formatDate(row.end_date)}`}>
      <form noValidate className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        start(async () => {
          const r = await markAttendance(projectId, { work_date: v.work_date, rows: [{ assignment_id: row.id, status: v.status as AttendanceStatus, check_in: v.check_in, check_out: v.check_out, notes: "" }] });
          if (r.ok) { toast.success("Attendance saved"); onClose(); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
        });
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date" required error={errors.work_date}>{(p) => <Input {...p} type="date" name="work_date" defaultValue={day} min={row.start_date} max={row.end_date < t ? row.end_date : t} />}</Field>
          <Field label="Status" required>{(p) => <Select {...p} name="status" defaultValue="present">{ATTENDANCE.map((s) => <option key={s} value={s}>{ATTENDANCE_LABELS[s]}</option>)}</Select>}</Field>
          <Field label="Check-in">{(p) => <Input {...p} type="time" name="check_in" defaultValue={hhmm(row.shift_start)} />}</Field>
          <Field label="Check-out">{(p) => <Input {...p} type="time" name="check_out" />}</Field>
        </div>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={pending}>Save attendance</Button></div>
      </form>
    </Modal>
  );
}

function ReplaceDialog({ row, onClose }: { row: RowVM; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sel, setSel] = useState<string[]>([]);
  const [from, setFrom] = useState(() => { const t = today(); return t < row.start_date ? row.start_date : t > row.end_date ? row.end_date : t; });
  const [err, setErr] = useState("");
  const [conflict, setConflict] = useState<string | null>(null);
  function submit(allow: boolean) {
    start(async () => {
      setErr("");
      const r = await replaceAssignment(row.id, { new_person_id: sel[0] ?? "", from_date: from, allow_double_booking: allow });
      if (r.ok) { toast.success("Replacement assigned"); onClose(); router.refresh(); }
      else if (r.code === "CONFLICT") setConflict(r.error);
      else { setErr(r.error); toast.error(r.error); }
    });
  }
  return (
    <Modal open onClose={onClose} title={`Replace ${row.name}`} description="The replacement takes the same role, rate, shift and instructions from the date below. Days already worked stay with the original person." className="max-w-3xl">
      <div className="space-y-4">
        <Field label="Replacement starts on" required>{(p) => <Input {...p} type="date" value={from} min={row.start_date} max={row.end_date} onChange={(e) => { setConflict(null); setFrom(e.target.value); }} />}</Field>
        <PersonPicker multi={false} selected={sel} onChange={(ids) => { setConflict(null); setSel(ids); }} excludeIds={[row.personId]} window={{ start: from, end: row.end_date, shift_start: hhmm(row.shift_start), shift_end: hhmm(row.shift_end) }} />
        {err && !conflict && <p role="alert" className="text-sm text-danger">{err}</p>}
        {conflict && <ConflictBox text={conflict} pending={pending} onForce={() => submit(true)} onBack={() => setConflict(null)} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!sel.length} onClick={() => submit(false)}>Replace</Button></div>
      </div>
    </Modal>
  );
}

function PaymentDialog({ row, payments, onClose }: { row: RowVM; payments: PaymentVM[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [voiding, setVoiding] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  return (
    <Modal open onClose={onClose} title={`Payments — ${row.name}`} description={`Earned ${formatINR(row.payable, { exact: true })} · Paid ${formatINR(row.paid, { exact: true })} · ${row.balance >= 0 ? "Balance" : "Advance held"} ${formatINR(Math.abs(row.balance), { exact: true })}`} className="max-w-2xl">
      <form noValidate className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const v = Object.fromEntries(new FormData(f)) as Record<string, string>;
        start(async () => {
          const r = await recordManpowerPayment(row.id, v as never);
          if (r.ok) { toast.success("Payment recorded"); f.reset(); setErrors({}); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
        });
      }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Type" required>{(p) => <Select {...p} name="kind" defaultValue="payment"><option value="payment">Payment</option><option value="advance">Advance</option></Select>}</Field>
          <Field label="Amount (₹)" required error={errors.amount}>{(p) => <Input {...p} name="amount" inputMode="decimal" defaultValue={row.balance > 0 ? String(row.balance) : ""} />}</Field>
          <Field label="Date" required error={errors.paid_on}>{(p) => <Input {...p} type="date" name="paid_on" defaultValue={today()} max={today()} />}</Field>
          <Field label="Method" required>{(p) => <Select {...p} name="method" defaultValue="cash">{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}</Select>}</Field>
          <Field label="Reference" className="sm:col-span-2" error={errors.reference}>{(p) => <Input {...p} name="reference" placeholder="UPI / cheque / receipt number" />}</Field>
        </div>
        <div className="flex justify-end"><Button type="submit" variant="primary" loading={pending}>Record</Button></div>
      </form>
      <h3 className="mb-2 mt-5 text-sm font-semibold">History</h3>
      {payments.length === 0 ? <p className="text-sm text-muted">No payments yet.</p> : (
        <ul className="divide-y divide-border rounded-md border border-border text-sm">
          {payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className={p.voided_at ? "text-muted line-through" : ""}>{formatDate(p.paid_on)} · {p.kind === "advance" ? "Advance" : "Payment"} · {PAYMENT_METHOD_LABELS[p.method as keyof typeof PAYMENT_METHOD_LABELS] ?? p.method}{p.reference ? ` · ${p.reference}` : ""}</span>
              <span className="flex items-center gap-2"><span className="tabular-nums font-medium">{formatINR(p.amount, { exact: true })}</span>
                {p.voided_at ? <span className="text-xs text-muted">Void: {p.voided_reason}</span> : voiding === p.id ? (
                  <span className="flex gap-1"><Input aria-label="Reason for voiding" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 w-40" />
                    <Button size="sm" variant="danger-outline" loading={pending} onClick={() => start(async () => { const r = await voidManpowerPayment(p.id, reason); if (r.ok) { toast.success("Payment voided"); setVoiding(null); setReason(""); router.refresh(); } else toast.error(r.error); })}>Void</Button></span>
                ) : <Button size="sm" variant="ghost" onClick={() => { setVoiding(p.id); setReason(""); }}>Void</Button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
