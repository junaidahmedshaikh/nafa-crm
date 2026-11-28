"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, CardHeader, DataTable, Td, Th } from "@/components/ui/layout";
import { markAttendance } from "@/lib/actions/manpower";
import { ATTENDANCE, ATTENDANCE_LABELS, shiftLabel, type AttendanceStatus } from "@/lib/manpower/calc";
import { formatDate } from "@/lib/datetime";

export type AttRowVM = { id: string; name: string; role: string; start_date: string; end_date: string; shift_start: string | null; shift_end: string | null; reporting_time: string | null };
export type AttRecord = { status: AttendanceStatus; check_in: string | null; check_out: string | null };
export type DaySummary = { date: string; scheduled: number; present: number; late: number; half_day: number; absent: number; unmarked: number };

const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

/** Daily deployment schedule + bulk attendance for one date, plus a per-date attendance summary. */
export function AttendancePanel({
  projectId, rows, records, today, minDate, maxDate, canWrite, summary,
}: {
  projectId: string; rows: AttRowVM[]; records: Record<string, Record<string, AttRecord>>; today: string; minDate: string; maxDate: string; canWrite: boolean; summary: DaySummary[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const initial = today < minDate ? minDate : today > maxDate ? maxDate : today;
  const [date, setDate] = useState(initial);
  const [edits, setEdits] = useState<Record<string, { status: AttendanceStatus | ""; check_in: string; check_out: string }>>({});
  const [error, setError] = useState("");
  const future = date > today;
  const scheduled = useMemo(() => rows.filter((r) => r.start_date <= date && r.end_date >= date), [rows, date]);

  const cell = (r: AttRowVM) => {
    const e = edits[`${date}|${r.id}`];
    if (e) return e;
    const rec = records[r.id]?.[date];
    return { status: (rec?.status ?? "") as AttendanceStatus | "", check_in: hhmm(rec?.check_in), check_out: hhmm(rec?.check_out) };
  };
  const patch = (r: AttRowVM, p: Partial<ReturnType<typeof cell>>) => setEdits((s) => ({ ...s, [`${date}|${r.id}`]: { ...cell(r), ...p } }));
  const markAll = (status: AttendanceStatus) => setEdits((s) => {
    const n = { ...s };
    for (const r of scheduled) { const c = cell(r); n[`${date}|${r.id}`] = { status, check_in: status === "absent" ? "" : c.check_in || hhmm(r.shift_start), check_out: status === "absent" ? "" : c.check_out }; }
    return n;
  });

  const dirty = scheduled.filter((r) => edits[`${date}|${r.id}`]?.status);
  function save() {
    setError("");
    start(async () => {
      const res = await markAttendance(projectId, {
        work_date: date,
        rows: dirty.map((r) => { const c = cell(r); return { assignment_id: r.id, status: c.status as AttendanceStatus, check_in: c.check_in, check_out: c.check_out, notes: "" }; }),
      });
      if (res.ok) { toast.success(`Attendance saved for ${res.data.saved} ${res.data.saved === 1 ? "person" : "people"}`); setEdits({}); router.refresh(); }
      else { setError(res.error); toast.error(res.error); }
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Daily deployment & attendance"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Attendance date" type="date" value={date} min={minDate} max={maxDate} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 w-40" />
              {canWrite && !future && scheduled.length > 0 && <>
                <Button size="sm" onClick={() => markAll("present")}>All present</Button>
                <Button size="sm" onClick={() => markAll("absent")}>All absent</Button>
              </>}
            </div>
          }
        />
        {scheduled.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">Nobody is scheduled on {formatDate(date)}.</p> : (
          <DataTable>
            <thead><tr><Th>Name</Th><Th>Role</Th><Th>Shift</Th><Th>Reports at</Th><Th>Status</Th><Th>Check-in</Th><Th>Check-out</Th></tr></thead>
            <tbody>
              {scheduled.map((r) => {
                const c = cell(r);
                return (
                  <tr key={r.id} className="border-t border-border">
                    <Td className="font-medium">{r.name}</Td><Td>{r.role}</Td><Td className="whitespace-nowrap">{shiftLabel(r.shift_start, r.shift_end)}</Td><Td>{hhmm(r.reporting_time) || "—"}</Td>
                    <Td>
                      <Select aria-label={`Attendance for ${r.name}`} value={c.status} disabled={!canWrite || future} onChange={(e) => patch(r, { status: e.target.value as AttendanceStatus, ...(e.target.value === "absent" ? { check_in: "", check_out: "" } : {}) })} className="h-8 w-32">
                        <option value="">Not marked</option>{ATTENDANCE.map((s) => <option key={s} value={s}>{ATTENDANCE_LABELS[s]}</option>)}
                      </Select>
                    </Td>
                    <Td><Input aria-label={`Check-in for ${r.name}`} type="time" value={c.check_in} disabled={!canWrite || future || c.status === "absent" || !c.status} onChange={(e) => patch(r, { check_in: e.target.value })} className="h-8 w-28" /></Td>
                    <Td><Input aria-label={`Check-out for ${r.name}`} type="time" value={c.check_out} disabled={!canWrite || future || c.status === "absent" || !c.status} onChange={(e) => patch(r, { check_out: e.target.value })} className="h-8 w-28" /></Td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
        {error && <p role="alert" className="px-5 pb-2 text-sm text-danger">{error}</p>}
        {future && scheduled.length > 0 && <p className="px-5 pb-3 text-xs text-muted">This day has not happened yet; attendance can be marked from the day itself.</p>}
        {canWrite && !future && scheduled.length > 0 && <div className="flex justify-end border-t border-border px-5 py-3"><Button variant="primary" loading={pending} disabled={!dirty.length} onClick={save}>Save attendance{dirty.length ? ` (${dirty.length})` : ""}</Button></div>}
      </Card>

      <Card>
        <CardHeader title="Attendance summary by date" />
        {summary.length === 0 ? <p className="px-5 py-6 text-center text-sm text-muted">No dates yet.</p> : (
          <DataTable>
            <thead><tr><Th>Date</Th><Th className="text-right">Scheduled</Th><Th className="text-right">Present</Th><Th className="text-right">Late</Th><Th className="text-right">Half day</Th><Th className="text-right">Absent</Th><Th className="text-right">Not marked</Th></tr></thead>
            <tbody>
              {summary.map((d) => (
                <tr key={d.date} className="border-t border-border">
                  <Td><button type="button" className="underline-offset-2 hover:underline" onClick={() => setDate(d.date)}>{formatDate(d.date)}</button></Td>
                  <Td className="text-right tabular-nums">{d.scheduled}</Td><Td className="text-right tabular-nums">{d.present}</Td><Td className="text-right tabular-nums">{d.late}</Td>
                  <Td className="text-right tabular-nums">{d.half_day}</Td><Td className={`text-right tabular-nums ${d.absent ? "text-danger" : ""}`}>{d.absent}</Td>
                  <Td className="text-right tabular-nums text-muted">{d.date <= today ? d.unmarked : "—"}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Card>
    </div>
  );
}
