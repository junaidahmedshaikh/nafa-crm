"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PersonDialog } from "@/components/manpower/person-dialog";
import { PersonPicker } from "@/components/manpower/person-picker";
import { assignManpower, type PersonSearchResult } from "@/lib/actions/manpower";
import { CATEGORY_LABELS } from "@/lib/manpower/calc";

const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

/** "+ Add Manpower": pick people from the central database (or add someone new without leaving the page), then set role, pay, dates, shift and reporting details. */
export function AddManpowerButton({ projectId, defaults }: { projectId: string; defaults: { start: string | null; end: string | null; location: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [newPerson, setNewPerson] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [people, setPeople] = useState<Record<string, PersonSearchResult>>({});
  const [refreshKey, setRefreshKey] = useState(0);
  const first = todayIST();
  const [v, setV] = useState({
    role: "", daily_rate: "", start_date: defaults.start ?? first, end_date: defaults.end ?? defaults.start ?? first, shift_start: "10:00", shift_end: "19:00",
    reporting_location: defaults.location, reporting_time: "09:30", instructions: "",
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setConflict(null); setV((s) => ({ ...s, [k]: e.target.value })); };
  const reset = () => { setSelected([]); setErrors({}); setConflict(null); };
  const close = () => { reset(); setOpen(false); };

  function choose(ids: string[]) {
    setConflict(null); setSelected(ids);
    const p = people[ids[0]];
    // Pre-fill role and rate from the first person chosen, but never overwrite something already typed.
    if (p) setV((s) => ({ ...s, role: s.role || CATEGORY_LABELS[p.category], daily_rate: s.daily_rate || (Number(p.default_daily_rate) ? String(Number(p.default_daily_rate)) : "") }));
  }

  function save(allow: boolean) {
    start(async () => {
      setErrors({});
      const r = await assignManpower({ project_id: projectId, person_ids: selected, ...v, allow_double_booking: allow });
      if (r.ok) { toast.success(`${r.data.count} ${r.data.count === 1 ? "person" : "people"} assigned`); close(); router.refresh(); return; }
      if (r.code === "CONFLICT") { setConflict(r.error); return; }
      setErrors(r.fieldErrors ?? {}); toast.error(r.error);
    });
  }

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" aria-hidden />Add Manpower</Button>
      <Modal open={open} onClose={close} title="Add Manpower" description="Choose from the central Manpower database. Set the dates first to see who is already booked." className="max-w-4xl">
        <div className="space-y-5">
          <section className="grid gap-3 sm:grid-cols-4" aria-label="Working dates and shift">
            <Field label="Working from" required error={errors.start_date}>{(p) => <Input {...p} type="date" value={v.start_date} onChange={set("start_date")} />}</Field>
            <Field label="Working to" required error={errors.end_date}>{(p) => <Input {...p} type="date" value={v.end_date} min={v.start_date} onChange={set("end_date")} />}</Field>
            <Field label="Shift start" error={errors.shift_start}>{(p) => <Input {...p} type="time" value={v.shift_start} onChange={set("shift_start")} />}</Field>
            <Field label="Shift end" error={errors.shift_end}>{(p) => <Input {...p} type="time" value={v.shift_end} onChange={set("shift_end")} />}</Field>
          </section>

          <section aria-label="Choose people" className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">People</h3>
              <Button size="sm" onClick={() => setNewPerson(true)}><UserPlus className="h-4 w-4" aria-hidden />New person</Button>
            </div>
            <PersonPicker
              multi selected={selected} onChange={choose} refreshKey={refreshKey}
              window={{ start: v.start_date, end: v.end_date, shift_start: v.shift_start, shift_end: v.shift_end, project_id: projectId }}
              onPeople={(rows) => setPeople((m) => ({ ...m, ...Object.fromEntries(rows.map((r) => [r.id, r])) }))}
            />
            {errors.person_ids && <p role="alert" className="text-xs text-danger">{errors.person_ids}</p>}
          </section>

          <section className="grid gap-3 sm:grid-cols-2" aria-label="Assignment details">
            <Field label="Role on this project" required error={errors.role}>{(p) => <Input {...p} value={v.role} onChange={set("role")} placeholder="e.g. Hostess, Brand promoter, Supervisor" />}</Field>
            <Field label="Daily payment for this event (₹)" required error={errors.daily_rate} hint="Applies to everyone selected; edit individually afterwards.">{(p) => <Input {...p} inputMode="decimal" value={v.daily_rate} onChange={set("daily_rate")} />}</Field>
            <Field label="Reporting location" error={errors.reporting_location}>{(p) => <Input {...p} value={v.reporting_location} onChange={set("reporting_location")} />}</Field>
            <Field label="Reporting time" error={errors.reporting_time}>{(p) => <Input {...p} type="time" value={v.reporting_time} onChange={set("reporting_time")} />}</Field>
            <Field label="Special instructions" className="sm:col-span-2" error={errors.instructions}>{(p) => <Textarea {...p} rows={2} value={v.instructions} onChange={set("instructions")} placeholder="Dress code, contact person at venue, briefing time…" />}</Field>
          </section>

          {conflict && (
            <div role="alert" className="rounded-md border border-danger/40 bg-danger-soft p-3 text-sm">
              <p className="font-semibold text-danger">Double-booking warning</p>
              <p className="mt-1">{conflict}.</p>
              <div className="mt-2 flex gap-2"><Button size="sm" variant="danger-outline" onClick={() => save(true)} loading={pending}>Assign anyway</Button><Button size="sm" onClick={() => setConflict(null)}>Change dates or people</Button></div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button onClick={close}>Cancel</Button>
            <Button variant="primary" loading={pending} disabled={!selected.length} onClick={() => save(false)}>Assign {selected.length ? `${selected.length} ` : ""}to project</Button>
          </div>
        </div>
      </Modal>
      <PersonDialog
        open={newPerson} onClose={() => setNewPerson(false)}
        onSaved={(p) => { setRefreshKey((k) => k + 1); setSelected((s) => [...s, p.id]); toast.success(`${p.label} selected`); }}
      />
    </>
  );
}
