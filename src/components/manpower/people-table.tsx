"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Download, FileDown, MapPin, Phone, Users, X } from "lucide-react";
import { toast } from "sonner";
import { PersonAvatar } from "@/components/manpower/person-avatar";
import { PersonRowActions } from "@/components/manpower/people-ui";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, DataTable, EmptyState, Td, Th } from "@/components/ui/layout";
import { listManpowerIds } from "@/lib/actions/manpower";
import { QuickVerify } from "@/components/manpower/profile-admin";
import { AVAILABILITY_LABELS, CATEGORY_LABELS, VERIFICATION_LABELS, categoryList } from "@/lib/manpower/calc";
import { PDF_MAX_PROFILES } from "@/lib/manpower/limits";
import { personCode, type PeopleFilters, type PersonRow } from "@/lib/manpower/repo";

const AV_TONE = { available: "success", limited: "warning", unavailable: "danger" } as const;
const VERIFY_TONE = { pending: "warning", approved: "success", rejected: "danger" } as const;
const MAX_BADGES = 3;

/** The Manpower directory with checkboxes: pick profiles, then download them as one client-ready PDF (one profile per page). */
export function PeopleTable({ rows, total, filters, canDelete, canManage = false, clearHref = "/manpower", filtersOn = false, children }: { rows: PersonRow[]; total: number; filters: PeopleFilters; canDelete: boolean; canManage?: boolean; clearHref?: string; filtersOn?: boolean; children?: React.ReactNode }) {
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
      {children}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm">
        <p className="text-muted" aria-live="polite">
          <span className="font-medium text-foreground">{total}</span> {total === 1 ? "person" : "people"}{filtersOn ? " match your filters" : ""}
          {rows.length > 0 && total > rows.length ? <> · showing {rows.length}</> : null}
        </p>
        {total > rows.length && rows.length > 0 && <Button size="sm" variant="ghost" loading={pending} onClick={selectAllMatching}>Select all {Math.min(total, PDF_MAX_PROFILES)} matching</Button>}
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={filtersOn ? "No one matches these filters" : "No one here yet"}
          description={filtersOn ? "Try removing a filter or searching a different name." : "Add a person, or share the registration form so people can sign up themselves."}
          action={filtersOn ? <LinkButton href={clearHref} variant="outline"><X className="h-4 w-4" aria-hidden />Clear filters</LinkButton> : undefined}
        />
      ) : (
        <DataTable>
          <thead><tr>
            <Th className="w-10"><input type="checkbox" className="h-4 w-4" aria-label="Select everyone on this page" checked={allOnPage} onChange={() => setPicked((p) => (allOnPage ? p.filter((id) => !onPage.includes(id)) : [...new Set([...p, ...onPage])]))} /></Th>
            <Th>Person</Th><Th>Work categories</Th><Th>Location</Th><Th className="text-right">Exp.</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th>
          </tr></thead>
          <tbody>
            {rows.map((p) => {
              const cats = categoryList(p);
              const vs = p.verification_status ?? "approved";
              return (
                <tr key={p.id} className={picked.includes(p.id) ? "bg-surface-muted/60" : "hover:bg-surface-muted/30"}>
                  <Td><input type="checkbox" className="h-4 w-4" aria-label={`Select ${p.full_name}`} checked={picked.includes(p.id)} onChange={() => toggle(p.id)} /></Td>
                  <Td>
                    <div className="flex items-center gap-3">
                      <PersonAvatar src={p.photo_thumb_uri} name={p.full_name} size={40} />
                      <div className="min-w-0">
                        <Link href={`/manpower/${p.id}`} className="block truncate font-medium hover:underline">{p.full_name}</Link>
                        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                          <span className="tabular-nums">{personCode(p.code)}</span>
                          <span className="inline-flex items-center gap-1 whitespace-nowrap"><Phone className="h-3 w-3" aria-hidden />{p.mobile}</span>
                        </p>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <span className="flex max-w-[240px] flex-wrap gap-1">
                      {cats.slice(0, MAX_BADGES).map((c) => <Badge key={c}>{CATEGORY_LABELS[c]}</Badge>)}
                      {cats.length > MAX_BADGES && <span title={cats.slice(MAX_BADGES).map((c) => CATEGORY_LABELS[c]).join(", ")}><Badge>+{cats.length - MAX_BADGES}</Badge></span>}
                    </span>
                  </Td>
                  <Td>
                    {p.city ? <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-muted" aria-hidden />{p.city}</span> : <span className="text-muted">—</span>}
                    {p.languages.length > 0 && <p className="mt-0.5 max-w-[180px] truncate text-xs text-muted" title={p.languages.join(", ")}>{p.languages.join(", ")}</p>}
                  </Td>
                  <Td className="whitespace-nowrap text-right tabular-nums">{Number(p.experience_years)} yrs</Td>
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      <Badge tone={VERIFY_TONE[vs]}>{VERIFICATION_LABELS[vs]}</Badge>
                      <Badge tone={AV_TONE[p.availability]}>{AVAILABILITY_LABELS[p.availability]}</Badge>
                      {p.is_active === false && <Badge>Inactive</Badge>}
                    </span>
                  </Td>
                  <Td>
                    <div className="flex items-center justify-end">
                      <a href={`/api/manpower/${p.id}/profile-pdf`} target="_blank" rel="noopener" aria-label={`Download ${p.full_name}'s profile as PDF`} title="Download profile PDF" className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-foreground/5"><FileDown className="h-4 w-4" aria-hidden /></a>
                      {canManage && vs === "pending" && <QuickVerify id={p.id} name={p.full_name} />}
                      <PersonRowActions person={p} canDelete={canDelete} />
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
      {picked.length > 0 && (
        <div className="sticky bottom-3 z-10 mx-3 mb-3 mt-1 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 shadow-lg" role="toolbar" aria-label="Selected profiles">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium" aria-live="polite">{picked.length} {picked.length === 1 ? "profile" : "profiles"} selected</span>
            <Button size="sm" variant="ghost" onClick={() => setPicked([])}><X className="h-4 w-4" aria-hidden />Clear</Button>
            {tooMany && <span role="alert" className="text-xs text-danger">A PDF holds up to {PDF_MAX_PROFILES} profiles. Deselect some.</span>}
          </div>
          <form method="post" action="/api/manpower/profiles-pdf" target="_blank">
            <input type="hidden" name="ids" value={picked.join(",")} />
            <Button type="submit" variant="primary" disabled={tooMany}><Download className="h-4 w-4" aria-hidden />Download Selected Profiles (PDF)</Button>
          </form>
        </div>
      )}
    </Card>
  );
}
