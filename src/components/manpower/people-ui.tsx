"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { PersonDialog } from "@/components/manpower/person-dialog";
import { deletePerson } from "@/lib/actions/manpower";
import type { PersonRow } from "@/lib/manpower/repo";

export function AddPersonButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" aria-hidden />Add person</Button>
      <PersonDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function PersonRowActions({ person, canDelete, redirectTo }: { person: PersonRow; canDelete: boolean; redirectTo?: string }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center justify-end gap-1">
      <Button size="icon" variant="ghost" aria-label={`Edit ${person.full_name}`} onClick={() => setEdit(true)}><Pencil className="h-4 w-4" /></Button>
      {canDelete && <Button size="icon" variant="ghost" aria-label={`Delete ${person.full_name}`} onClick={() => setDel(true)}><Trash2 className="h-4 w-4 text-danger" /></Button>}
      <PersonDialog open={edit} onClose={() => setEdit(false)} person={person} />
      <ConfirmDialog
        open={del} onClose={() => setDel(false)} pending={pending} confirmLabel="Delete" title={`Delete ${person.full_name}?`}
        description="They are removed from search and the project picker. Their past assignments, attendance and payments are kept."
        onConfirm={() => start(async () => { const r = await deletePerson(person.id); if (r.ok) { toast.success("Deleted"); setDel(false); if (redirectTo) router.push(redirectTo); else router.refresh(); } else toast.error(r.error); })}
      />
    </div>
  );
}
