import Link from "next/link";
import { notFound } from "next/navigation";
import { NoFinanceAccess, StatCard } from "@/components/finance/bits";
import { PersonRowActions } from "@/components/manpower/people-ui";
import { FileDown } from "lucide-react";
import { PersonAvatar } from "@/components/manpower/person-avatar";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { todayIST } from "@/lib/documents/repo";
import { Card, CardHeader, DataTable, DetailList, EmptyState, PageHeader, Td, Th } from "@/components/ui/layout";
import { requireMember } from "@/lib/auth";
import { formatDate } from "@/lib/datetime";
import { getFinanceAccess, projectCode } from "@/lib/finance/repo";
import { formatINR } from "@/lib/format";
import {
  ASSIGNMENT_STATUS_LABELS, ATTENDANCE_LABELS, AVAILABILITY_LABELS, WORK_MODE_LABELS, categoryList, categoryNames, yesNo, ageFrom, formatHeight, CATEGORY_LABELS, DAY_FACTOR, PAY_STATUS_LABELS, daysEarned, paidTotals, payable, paymentPosition, shiftLabel, type AttendanceStatus,
} from "@/lib/manpower/calc";
import { getGallery, getPerson, getPersonHistory, getRegistrationExtras, personCode } from "@/lib/manpower/repo";
import { ProfileAdmin } from "@/components/manpower/profile-admin";
import { FileText } from "lucide-react";

export const metadata = { title: "Manpower profile" };
const PAY_TONE = { pending: "warning", partial: "info", paid: "success" } as const;

export default async function ManpowerProfilePage({ params }: PageProps<"/manpower/[id]">) {
  const { id } = await params;
  const { supabase } = await requireMember();
  const access = await getFinanceAccess(supabase);
  if (!access.any) return <><PageHeader title="Manpower" /><NoFinanceAccess /></>;
  const person = await getPerson(supabase, id);
  if (!person) notFound();
  const [h, gallery, extras] = await Promise.all([getPersonHistory(supabase, id), getGallery(supabase, id), getRegistrationExtras(supabase, id)]);

  const att = new Map<string, typeof h.attendance>();
  for (const r of h.attendance) att.set(r.assignment_id, [...(att.get(r.assignment_id) ?? []), r]);
  const count = (s: AttendanceStatus) => h.attendance.filter((r) => r.status === s).length;
  const totalEarned = h.assignments.reduce((t, a) => t + payable(a.daily_rate, att.get(a.id) ?? []), 0);
  const totalPaid = paidTotals(h.payments).paid;
  const daysWorked = daysEarned(h.attendance);
  const marked = h.attendance.length;
  const reliability = marked ? Math.round(((marked - count("absent")) / marked) * 100) : null;

  return (
    <>
      <PageHeader
        title={person.full_name}
        breadcrumbs={[{ label: "Manpower", href: "/manpower" }, { label: personCode(person.code) }]}
        description={`${personCode(person.code)} · ${categoryNames(person)}${person.city ? ` · ${person.city}` : ""}`}
        actions={<><LinkButton href={`/api/manpower/${person.id}/profile-pdf`} variant="outline" target="_blank"><FileDown className="h-4 w-4" aria-hidden />Download profile (PDF)</LinkButton><PersonRowActions person={person} canDelete={access.manage} redirectTo="/manpower" /></>}
      />
      <div className="space-y-4">
        {access.manage && (
          <ProfileAdmin id={person.id} status={person.verification_status ?? "approved"} active={person.is_active !== false} notes={person.notes ?? ""} registered={person.registered_at ? formatDate(person.registered_at) : null} />
        )}
        <Card>
          <CardHeader title="Profile" />
          <div className="grid gap-6 p-5 md:grid-cols-[180px_1fr]">
            <PersonAvatar src={person.photo_data_uri ?? person.photo_thumb_uri} name={person.full_name} size={180} rounded="lg" className="h-[240px] w-[180px] border border-border" />
            <div className="space-y-5">
              <DetailList items={[
                { label: "Mobile (internal only)", value: person.mobile }, { label: "Alternate mobile (internal only)", value: person.alt_mobile }, { label: "Email (internal only)", value: person.email },
                { label: "Work categories", value: <span className="flex flex-wrap gap-1">{categoryList(person).map((c) => <Badge key={c}>{CATEGORY_LABELS[c]}</Badge>)}</span> }, { label: "Location", value: person.city },
                { label: "Age", value: ageFrom(person.date_of_birth, todayIST()) ? `${ageFrom(person.date_of_birth, todayIST())} years` : "" }, { label: "Height", value: formatHeight(person.height_cm) },
                { label: "Languages", value: person.languages.join(", ") }, { label: "Education", value: person.education },
                { label: "Skills & specializations", value: person.skills }, { label: "Experience", value: `${Number(person.experience_years)} years` },
                { label: "Availability", value: AVAILABILITY_LABELS[person.availability] },
                { label: "Gender", value: person.gender ? person.gender[0].toUpperCase() + person.gender.slice(1) : "" }, { label: "WhatsApp (internal only)", value: person.whatsapp },
                { label: "Area", value: person.area }, { label: "Address (internal only)", value: person.address },
                { label: "Weight", value: person.weight_kg ? `${Number(person.weight_kg)} kg` : "" }, { label: "Current occupation", value: person.occupation },
                { label: "Previous company / agency", value: person.previous_agency },
                { label: "Preferred work", value: person.preferred_work }, { label: "Preferred locations", value: person.preferred_locations },
                { label: "Corporate events", value: yesNo(person.avail_corporate) }, { label: "Weddings", value: yesNo(person.avail_weddings) },
                { label: "Brand activations", value: yesNo(person.avail_brand_activation) }, { label: "Mall promotions", value: yesNo(person.avail_mall) },
                { label: "Outdoor events", value: yesNo(person.avail_outdoor) }, { label: "Willing to travel", value: yesNo(person.willing_to_travel) },
                { label: "Expected daily payment (internal)", value: person.expected_daily_salary ? formatINR(person.expected_daily_salary, { exact: true }) : "" },
                { label: "Availability type", value: person.work_mode ? WORK_MODE_LABELS[person.work_mode] : "" },
              ]} />
              {([["Professional description", person.description], ["Work experience", person.work_experience], ["Additional information", person.additional_info]] as const).map(([label, text]) =>
                text ? <div key={label}><h3 className="text-xs font-medium uppercase tracking-wide text-muted">{label}</h3><p className="mt-1 whitespace-pre-wrap text-sm">{text}</p></div> : null)}
            </div>
          </div>
        </Card>

        {gallery.length > 0 && (
          <Card>
            <CardHeader title={`Photographs (${gallery.length})`} />
            <ul className="flex flex-wrap gap-3 p-5">
              {gallery.map((g, i) => (
                <li key={g.id}><PersonAvatar src={g.data_uri} name={`${person.full_name}, photo ${i + 1}`} size={120} rounded="lg" className="h-[160px] w-[120px] border border-border" /></li>
              ))}
            </ul>
          </Card>
        )}

        {extras.experience.length > 0 && (
          <Card>
            <CardHeader title={`Work history (${extras.experience.length})`} />
            <ol className="divide-y divide-border">
              {extras.experience.map((e) => (
                <li key={e.id} className="px-5 py-3 text-sm">
                  <p className="font-medium">{[e.event_name, e.event_type && `(${e.event_type})`].filter(Boolean).join(" ") || "Experience"}</p>
                  <p className="text-xs text-muted">{[e.role, e.duration].filter(Boolean).join(" · ")}</p>
                  {e.description && <p className="mt-1 whitespace-pre-wrap">{e.description}</p>}
                </li>
              ))}
            </ol>
          </Card>
        )}

        {extras.documents.length > 0 && (
          <Card>
            <CardHeader title="Uploaded documents" />
            <ul className="divide-y divide-border">
              {extras.documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-muted" aria-hidden /><span className="truncate">{d.kind === "resume" ? "Résumé" : "ID proof"} · {d.filename}</span>{d.kind === "id_proof" && <Badge tone="warning">Restricted</Badge>}</span>
                  <a href={`/api/manpower/${person.id}/documents/${d.id}`} target="_blank" rel="noopener noreferrer" className="shrink-0 text-accent underline">View</a>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Projects worked" value={String(new Set(h.assignments.filter((a) => a.status !== "removed" && a.status !== "declined").map((a) => a.project_id)).size)} />
          <StatCard label="Days worked" value={String(daysWorked)} hint={`${count("present")} present · ${count("late")} late · ${count("half_day")} half · ${count("absent")} absent`} />
          <StatCard label="Attendance rate" value={reliability === null ? "—" : `${reliability}%`} hint="Days not absent" tone={reliability !== null && reliability < 80 ? "bad" : "neutral"} />
          {access.manage && <StatCard label="Earned / paid" value={`${formatINR(totalEarned)} / ${formatINR(totalPaid)}`} hint={totalEarned - totalPaid > 0 ? `${formatINR(totalEarned - totalPaid)} still to pay` : "Settled"} tone={totalEarned - totalPaid > 0 ? "bad" : "neutral"} />}
        </div>

        <Card>
          <CardHeader title="Assignment history" />
          {h.assignments.length === 0 ? <EmptyState title="Not assigned to any project yet" description="Assign them from a project’s Manpower tab." /> : (
            <DataTable>
              <thead><tr><Th>Project</Th><Th>Role</Th><Th>Dates</Th><Th>Shift</Th><Th className="text-right">Rate</Th><Th>Status</Th><Th className="text-right">Days</Th>{access.manage && <Th>Payment</Th>}</tr></thead>
              <tbody>
                {h.assignments.map((a) => {
                  const rows = att.get(a.id) ?? [];
                  const pos = paymentPosition(payable(a.daily_rate, rows), paidTotals(h.payments.filter((p) => p.assignment_id === a.id)).paid);
                  return (
                    <tr key={a.id}>
                      <Td>{a.project ? <Link className="font-medium hover:underline" href={`/projects/${a.project.id}?tab=manpower`}>{a.project.name}</Link> : "—"}{a.project && <span className="block text-xs text-muted">{projectCode(a.project.project_number)}</span>}</Td>
                      <Td>{a.role}</Td><Td className="whitespace-nowrap">{a.start_date === a.end_date ? formatDate(a.start_date) : `${formatDate(a.start_date)} – ${formatDate(a.end_date)}`}</Td>
                      <Td className="whitespace-nowrap">{shiftLabel(a.shift_start, a.shift_end)}</Td><Td className="text-right tabular-nums">{formatINR(a.daily_rate, { exact: true })}</Td>
                      <Td><Badge tone={a.status === "confirmed" ? "success" : a.status === "pending" ? "warning" : a.status === "declined" ? "danger" : "neutral"}>{ASSIGNMENT_STATUS_LABELS[a.status]}</Badge></Td>
                      <Td className="text-right tabular-nums">{daysEarned(rows)}</Td>
                      {access.manage && <Td><Badge tone={PAY_TONE[pos.status]}>{PAY_STATUS_LABELS[pos.status]}</Badge><span className="block text-xs text-muted tabular-nums">{formatINR(pos.paid)} / {formatINR(pos.payable)}</span></Td>}
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          )}
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Attendance history" />
            {h.attendance.length === 0 ? <p className="px-5 py-6 text-center text-sm text-muted">No attendance recorded yet.</p> : (
              <ul className="max-h-96 divide-y divide-border overflow-y-auto text-sm">
                {[...h.attendance].sort((a, b) => (a.work_date < b.work_date ? 1 : -1)).slice(0, 100).map((r) => {
                  const a = h.assignments.find((x) => x.id === r.assignment_id);
                  return <li key={`${r.assignment_id}${r.work_date}`} className="flex items-center justify-between gap-2 px-5 py-2"><span>{formatDate(r.work_date)} <span className="text-xs text-muted">· {a?.project?.name ?? "—"}</span></span><Badge tone={DAY_FACTOR[r.status] > 0 ? "success" : "danger"}>{ATTENDANCE_LABELS[r.status]}</Badge></li>;
                })}
              </ul>
            )}
          </Card>
          {access.manage && (
            <Card>
              <CardHeader title="Payment history" />
              {h.payments.length === 0 ? <p className="px-5 py-6 text-center text-sm text-muted">No payments recorded yet.</p> : (
                <ul className="max-h-96 divide-y divide-border overflow-y-auto text-sm">
                  {h.payments.slice(0, 100).map((p) => {
                    const a = h.assignments.find((x) => x.id === p.assignment_id);
                    return <li key={p.id} className={`flex items-center justify-between gap-2 px-5 py-2 ${p.voided_at ? "text-muted line-through" : ""}`}><span>{formatDate(p.paid_on)} · {p.kind === "advance" ? "Advance" : "Payment"} <span className="text-xs text-muted">· {a?.project?.name ?? "—"}</span></span><span className="tabular-nums font-medium">{formatINR(p.amount, { exact: true })}</span></li>;
                  })}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
