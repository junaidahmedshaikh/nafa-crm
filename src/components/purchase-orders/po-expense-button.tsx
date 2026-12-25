"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { addPoToExpenses } from "@/lib/actions/purchase-orders";

export function PoExpenseButton({ id, categories }: { id: string; categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button onClick={() => setOpen(true)}>Add to project expenses</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add to project expenses" description="Records the order total and its GST as a vendor bill on the project. Do this once the bill arrives." className="max-w-md">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await addPoToExpenses(id, String(f.get("category")), String(f.get("bill") ?? ""));
            if (r.ok) { toast.success("Added to project expenses"); setOpen(false); router.refresh(); } else toast.error(r.error);
          });
        }}>
          <Field label="Expense category">{(p) => <Select {...p} name="category" required defaultValue=""><option value="" disabled>Choose…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          <Field label="Vendor bill number (optional)">{(p) => <Input {...p} name="bill" maxLength={100} />}</Field>
          <div className="flex justify-end gap-2"><Button type="button" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="primary" loading={pending}>Add expense</Button></div>
        </form>
      </Modal>
    </>
  );
}
