"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Download, FileDown } from "lucide-react";
import { toast } from "sonner";
import { PersonAvatar } from "@/components/manpower/person-avatar";
import { PersonRowActions } from "@/components/manpower/people-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, DataTable, EmptyState, Td, Th } from "@/components/ui/layout";
import { listManpowerIds } from "@/lib/actions/manpower";
import { QuickVerify } from "@/components/manpower/profile-admin";
import { AVAILABILITY_LABELS, CATEGORY_LABELS, VERIFICATION_LABELS, categoryList } from "@/lib/manpower/calc";
import { PDF_MAX_PROFILES } from "@/lib/manpower/limits";
import { personCode, type PeopleFilters, type PersonRow } from "@/lib/manpower/repo";

const AV_TONE = { available: "success", limited: "warning", unavailable: "danger" } as const;
const VERIFY_TONE = { pending: "warning", approved: "success", rejected: "danger" } as const;

/** The Manpower directory with checkboxes: pick profiles, then download them as one client-ready PDF (one profile per page). */
export function PeopleTable({ rows, total, filters, canDelete, canManage = false, children }: { rows: PersonRow[]; total: number; filters: PeopleFilters; canDelete: boolean; canManage?: boolean; children?: React.ReactNode }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const onPage = rows.map((r) => r.id);
  const allOnPage = onPage.length > 0 && onPage.every((id) => picked.includes(id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const tooMany = picked.length > PDF_MAX_PROFILES;

  function selectAllMatching() {
    start(async () => {
      const r = await listManpowerIds(filters);
      if (!r.ok) { toast.error(r.error); return; }
      setPicked(r.data.ids);
      if (r.data.total > r.data.ids.length) toast.message(`Selected the first ${r.data.ids.length} of ${r.data.total} matches. Narrow the search to choose others.`);
    });
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3" role="toolbar" aria-label="Profile selection">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => setPicked((p) => [...new Set([...p, ...onPage])])} disabled={!rows.length || allOnPage}>Select all</Button>
          <Button size="sm" onClick={() => setPicked([])} disabled={!picked.length}>Deselect all</Button>
          {total > rows.length && <Button size="sm" variant="ghost" loading={pending} onClick={selectAllMatching}>Select all {Math.min(total, 100)} matching</Button>}
          <span className="text-sm font-medium" aria-live="polite">{picked.length} {picked.length === 1 ? "profile" : "profiles"} selected</span>
        </div>
        <form method="post" action="/api/manpower/profiles-pdf" target="_blank">
          <input type="hidden" name="ids" value={picked.join(",")} />
          <Button type="submit" variant="primary" disabled={!picked.length || tooMany}><Download className="h-4 w-4" aria-hidden />Download Selected Profiles (PDF)</Button>
        </form>
      </div>
      {tooMany && <p role="alert" className="border-b border-border px-4 py-2 text-xs text-danger">A single PDF can hold up to {PDF_MAX_PROFILES} profiles. Deselect some and download again.</p>}
      {children}
      {rows.length === 0 ? (
        <EmptyState title="No one found" description="Add your first person, or try different filters." />
      ) : (
        <DataTable>
          <thead><tr>
            <Th className="w-10"><input type="checkbox" className="h-4 w-4" aria-label="Select everyone on this page" checked={allOnPage} onChange={() => setPicked((p) => (allOnPage ? p.filter((id) => !onPage.includes(id)) : [...new Set([...p, ...onPage])]))} /></Th>
            <Th>Name</Th><Th>ID</Th><Th>Work categories</Th><Th>Mobile</Th><Th>Location</Th><Th>Languages</Th><Th className="text-right">Exp.</Th><Th>Availability</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th>
          </tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={picked.includes(p.id) ? "bg-surface-muted/60" : ""}>
                <Td><input type="checkbox" className="h-4 w-4" aria-label={`Select ${p.full_name}`} checked={picked.includes(p.id)} onChange={() => toggle(p.id)} /></Td>
                <Td><Link href={`/manpower/${p.id}`} className="flex items-center gap-3 font-medium hover:underline"><PersonAvatar src={p.photo_thumb_uri} name={p.full_name} size={36} />{p.full_name}</Link></Td>
                <Td className="whitespace-nowrap text-muted">{personCode(p.code)}</Td>
                <Td><span className="flex max-w-[220px] flex-wrap gap-1">{categoryList(p).map((c) => <Badge key={c}>{CATEGORY_LABELS[c]}</Badge>)}</span></Td><Td className="whitespace-nowrap">{p.mobile}</Td><Td>{p.city || "—"}</Td><Td>{p.languages.join(", ") || "—"}</Td>
                <Td className="text-right tabular-nums">{Number(p.experience_years)} yrs</Td>
                <Td><Badge tone={AV_TONE[p.availability]}>{AVAILABILITY_LABELS[p.availability]}</Badge></Td>
                <Td><span className="flex flex-wrap gap-1"><Badge tone={VERIFY_TONE[p.verification_status ?? "approved"]}>{VERIFICATION_LABELS[p.verification_status ?? "approved"]}</Badge>{p.is_active === false && <Badge>Inactive</Badge>}</span></Td>
                <Td>
                  <div className="flex items-center justify-end">
                    <a href={`/api/manpower/${p.id}/profile-pdf`} target="_blank" rel="noopener" aria-label={`Download ${p.full_name}'s profile as PDF`} title="Download profile PDF" className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-foreground/5"><FileDown className="h-4 w-4" aria-hidden /></a>
                    {canManage && p.verification_status === "pending" && <QuickVerify id={p.id} name={p.full_name} />}
                    <PersonRowActions person={p} canDelete={canDelete} />
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </Card>
  );
}
