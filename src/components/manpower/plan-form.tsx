"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { saveManpowerPlan } from "@/lib/actions/manpower";

/** How many people the project needs and the manpower budget: the targets the dashboard compares against. */
export function ManpowerPlanForm({ projectId, required, budget }: { projectId: string; required: number; budget: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget)) as { required: string; budget: string };
        start(async () => {
          const r = await saveManpowerPlan(projectId, v);
          if (r.ok) { toast.success("Manpower plan saved"); setErrors({}); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
        });
      }}
    >
      <Field label="Manpower required" error={errors.required}>{(p) => <Input {...p} name="required" inputMode="numeric" defaultValue={String(required)} className="w-36" />}</Field>
      <Field label="Manpower budget (₹)" error={errors.budget}>{(p) => <Input {...p} name="budget" inputMode="decimal" defaultValue={String(budget)} className="w-44" />}</Field>
      <Button type="submit" loading={pending}>Save plan</Button>
    </form>
  );
}
