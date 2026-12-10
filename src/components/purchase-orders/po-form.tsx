"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FormSection, Input, Select, Textarea } from "@/components/ui/form";
import { Card } from "@/components/ui/layout";
import { ClientSection, ConfigEditor, ItemsEditor, PreviewPane, SummaryPanel } from "@/components/documents/builder-parts";
import { previewPurchaseOrder, savePurchaseOrder } from "@/lib/actions/purchase-orders";
import type { LeadOption } from "@/lib/documents/repo";
import type { PoPickers } from "@/lib/purchase-orders/repo";
import { poInputSchema, type PoFormValues, type PoInput } from "@/lib/purchase-orders/schemas";
import { cn } from "@/lib/utils";

const errText = (e: unknown): string | undefined => (e && typeof e === "object" && "message" in e ? String((e as { message?: unknown }).message ?? "") || undefined : undefined);

/** Create / edit a purchase order, with a live PDF-accurate preview. Everything is saved as a draft the team can then send. */
export function PoForm({ id, number, nextNumber, defaults, leads, pickers }: { id?: string; number?: string; nextNumber?: string; defaults: PoFormValues; leads: LeadOption[]; pickers: PoPickers }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<"summary" | "preview">("summary");
  const form = useForm<PoFormValues, unknown, PoInput>({ resolver: zodResolver(poInputSchema), defaultValues: defaults, mode: "onBlur" });
  const { register, handleSubmit, control, setValue, formState: { errors } } = form;
  const watched = useWatch({ control });

  function save() {
    start(async () => {
      const res = await savePurchaseOrder(form.getValues(), id);
      if (res.ok) { toast.success(id ? "Purchase order saved" : "Purchase order created"); router.push(`/purchase-orders/${res.data.id}`); return; }
      for (const [name, message] of Object.entries(res.fieldErrors ?? {})) form.setError(name as never, { type: "server", message });
      toast.error(res.error);
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={handleSubmit(save, () => toast.error("Please fix the highlighted fields."))} noValidate className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-5">
          <FormSection title="Order details" description={number ? `Purchase order ${number}` : nextNumber ? `Next PO number: ${nextNumber} (assigned automatically when you save).` : "A PO number is allocated automatically when you save."}>
            <Field label="Reference number" hint="The client's PO number, or your own reference" error={errText(errors.reference_number)}>{(p) => <Input {...p} {...register("reference_number")} />}</Field>
            <Field label="PO date" required error={errText(errors.po_date)}>{(p) => <Input {...p} {...register("po_date")} type="date" />}</Field>
            <Field label="Project" className="sm:col-span-2" hint="Optional. Link this order to a project; several orders can share one project.">
              {(p) => (
                <Select
                  {...p} value={watched.project_id ?? ""}
                  onChange={(e) => {
                    const pr = pickers.projects.find((x) => x.id === e.target.value);
                    setValue("project_id", e.target.value, { shouldDirty: true });
                    if (!pr) return;
                    setValue("project_name", pr.name, { shouldDirty: true });
                    if (!form.getValues("delivery_date") && pr.start_date) setValue("delivery_date", pr.start_date);
                    const co = pickers.companies.find((c) => c.id === pr.company_id);
                    if (co && !form.getValues("client_company")) {
                      setValue("company_id", co.id); setValue("contact_id", co.contact_id ?? "");
                      setValue("client_company", co.name); setValue("client_name", co.contact_name); setValue("client_email", co.email); setValue("client_phone", co.phone); setValue("client_address", co.address);
                    }
                    if (pr.lead_id && !form.getValues("lead_id")) setValue("lead_id", pr.lead_id);
                  }}
                >
                  <option value="">— Not linked to a project —</option>
                  {pickers.projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Project / campaign name" className="sm:col-span-2" error={errText(errors.project_name)}>{(p) => <Input {...p} {...register("project_name")} />}</Field>
            <Field label="Delivery / execution date" error={errText(errors.delivery_date)}>{(p) => <Input {...p} {...register("delivery_date")} type="date" />}</Field>
            <Field label="Valid until" hint="If applicable" error={errText(errors.valid_until)}>{(p) => <Input {...p} {...register("valid_until")} type="date" />}</Field>
          </FormSection>

          <FormSection title="Vendor / supplier" description="Pick an existing vendor to avoid duplicates, or type the details for a one-off supplier. The order is emailed to this address.">
            <input type="hidden" {...register("vendor_id")} />
            <Field label="Existing vendor" className="sm:col-span-2">
              {(p) => (
                <Select
                  {...p} value={watched.vendor_id ?? ""}
                  onChange={(e) => {
                    const v = pickers.vendors.find((x) => x.id === e.target.value);
                    setValue("vendor_id", e.target.value, { shouldDirty: true });
                    if (!v) return;
                    setValue("vendor_name", v.name, { shouldDirty: true }); setValue("vendor_gstin", v.gstin, { shouldDirty: true });
                    setValue("vendor_email", v.email, { shouldDirty: true }); setValue("vendor_phone", v.phone, { shouldDirty: true });
                  }}
                >
                  <option value="">— Enter a new vendor below —</option>
                  {pickers.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Vendor name" required error={errText(errors.vendor_name)}>{(p) => <Input {...p} {...register("vendor_name")} />}</Field>
            <Field label="Contact person" error={errText(errors.vendor_contact)}>{(p) => <Input {...p} {...register("vendor_contact")} />}</Field>
            <Field label="Address" className="sm:col-span-2" error={errText(errors.vendor_address)}>{(p) => <Textarea {...p} {...register("vendor_address")} rows={2} />}</Field>
            <Field label="Email" error={errText(errors.vendor_email)}>{(p) => <Input {...p} {...register("vendor_email")} type="email" />}</Field>
            <Field label="Phone" error={errText(errors.vendor_phone)}>{(p) => <Input {...p} {...register("vendor_phone")} inputMode="tel" />}</Field>
            <Field label="GSTIN" hint="Leave blank for a vendor without GST" error={errText(errors.vendor_gstin)}>{(p) => <Input {...p} {...register("vendor_gstin")} className="uppercase" />}</Field>
          </FormSection>

          <ClientSection requireNames leads={leads} companies={pickers.companies} />

          <ItemsEditor catalogue={[]} showUnit />
          {errText(errors.items) && <p role="alert" className="text-sm text-danger">{errText(errors.items)}</p>}
          <ConfigEditor noFee />

          <FormSection title="Terms & conditions" description="Only the sections you fill in are printed on the order.">
            <Field label="Payment terms" className="sm:col-span-2" error={errText(errors.payment_terms)}>{(p) => <Textarea {...p} {...register("payment_terms")} rows={2} placeholder="e.g. 50% advance, balance within 7 days of delivery" />}</Field>
            <Field label="Delivery / execution terms" className="sm:col-span-2" error={errText(errors.delivery_terms)}>{(p) => <Textarea {...p} {...register("delivery_terms")} rows={2} />}</Field>
            <Field label="Scope of work" className="sm:col-span-2" error={errText(errors.scope_of_work)}>{(p) => <Textarea {...p} {...register("scope_of_work")} rows={3} />}</Field>
            <Field label="Additional requirements / special instructions" className="sm:col-span-2" error={errText(errors.additional_requirements)}>{(p) => <Textarea {...p} {...register("additional_requirements")} rows={2} />}</Field>
            <Field label="Cancellation / modification terms" className="sm:col-span-2" error={errText(errors.cancellation_terms)}>{(p) => <Textarea {...p} {...register("cancellation_terms")} rows={2} />}</Field>
            <Field label="Other notes" className="sm:col-span-2" error={errText(errors.notes)}>{(p) => <Textarea {...p} {...register("notes")} rows={2} />}</Field>
          </FormSection>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Link href={id ? `/purchase-orders/${id}` : "/purchase-orders"} className="inline-flex h-9 items-center rounded-md border border-border-strong bg-surface px-4 text-sm font-medium hover:bg-surface-muted">Cancel</Link>
            <Button type="submit" variant="primary" loading={pending}>{id ? "Save changes" : "Save purchase order"}</Button>
          </div>
        </div>

        <aside className="xl:sticky xl:top-20 xl:self-start">
          <Card className="p-4">
            <div role="tablist" className="mb-4 flex gap-1 border-b border-border">
              {(["summary", "preview"] as const).map((t) => (
                <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
                  className={cn("-mb-px border-b-2 px-3 pb-2 text-sm font-medium", tab === t ? "border-nav" : "border-transparent text-muted hover:text-foreground")}>{t === "summary" ? "Totals" : "Preview"}</button>
              ))}
            </div>
            {tab === "summary" ? <SummaryPanel /> : <PreviewPane deps={watched} load={() => previewPurchaseOrder(form.getValues(), number ?? null)} />}
          </Card>
        </aside>
      </form>
    </FormProvider>
  );
}
