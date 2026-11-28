"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PhotoUploader, type PhotoValue } from "@/components/manpower/photo-uploader";
import { savePerson } from "@/lib/actions/manpower";
import { AVAILABILITY, AVAILABILITY_LABELS, CATEGORIES, CATEGORY_LABELS } from "@/lib/manpower/calc";
import type { PersonRow } from "@/lib/manpower/repo";

/** Add or edit someone in the central Manpower database. onSaved receives the new/updated person so a caller (e.g. a project) can use them at once. */
export function PersonDialog({
  open, onClose, person, defaultCategory, onSaved,
}: { open: boolean; onClose: () => void; person?: PersonRow | null; defaultCategory?: string; onSaved?: (p: { id: string; label: string }) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<PhotoValue>({ action: "keep", full: null, thumb: null });
  const [name, setName] = useState(person?.full_name ?? "");
  const close = () => { setErrors({}); setPhoto({ action: "keep", full: null, thumb: null }); onClose(); };

  return (
    <Modal open={open} onClose={close} title={person ? "Edit person" : "Add to Manpower database"} description="One record per person, shared by every project. Mobile and email stay internal and never appear on shared PDFs." className="max-w-3xl">
      <form
        key={person?.id ?? "new"}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          start(async () => {
            const r = await savePerson({ ...v, photo_action: photo.action, photo_data_uri: photo.full ?? undefined, photo_thumb_uri: photo.thumb ?? undefined } as never, person?.id);
            if (r.ok) { toast.success(person ? "Saved" : "Added to the Manpower database"); onSaved?.(r.data); close(); router.refresh(); }
            else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
          });
        }}
      >
        <PhotoUploader value={photo} onChange={setPhoto} personName={name} existingThumb={person?.photo_thumb_uri} error={errors.photo} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors.full_name}>{(p) => <Input {...p} name="full_name" defaultValue={person?.full_name ?? ""} autoComplete="off" onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Mobile number" required error={errors.mobile}>{(p) => <Input {...p} name="mobile" inputMode="tel" defaultValue={person?.mobile ?? ""} placeholder="10-digit mobile" autoComplete="off" />}</Field>
          <Field label="Category" required error={errors.category}>
            {(p) => <Select {...p} name="category" defaultValue={person?.category ?? defaultCategory ?? "hostess"}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>}
          </Field>
          <Field label="City / location" error={errors.city}>{(p) => <Input {...p} name="city" defaultValue={person?.city ?? ""} />}</Field>
          <Field label="Languages" hint="Comma separated, e.g. Hindi, English, Marathi" error={errors.languages}>{(p) => <Input {...p} name="languages" defaultValue={person?.languages?.join(", ") ?? ""} />}</Field>
          <Field label="Experience (years)" error={errors.experience_years}>{(p) => <Input {...p} name="experience_years" inputMode="decimal" defaultValue={person ? String(Number(person.experience_years)) : "0"} />}</Field>
          <Field label="Usual daily rate (₹)" hint="Pre-fills new assignments; each project can set its own." error={errors.default_daily_rate}>{(p) => <Input {...p} name="default_daily_rate" inputMode="decimal" defaultValue={person ? String(Number(person.default_daily_rate)) : ""} />}</Field>
          <Field label="Availability" error={errors.availability}>
            {(p) => <Select {...p} name="availability" defaultValue={person?.availability ?? "available"}>{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAILABILITY_LABELS[a]}</option>)}</Select>}
          </Field>
          <Field label="Gender" error={errors.gender}>
            {(p) => <Select {...p} name="gender" defaultValue={person?.gender ?? ""}><option value="">—</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></Select>}
          </Field>
          <Field label="Alternate mobile" error={errors.alt_mobile}>{(p) => <Input {...p} name="alt_mobile" inputMode="tel" defaultValue={person?.alt_mobile ?? ""} />}</Field>
          <Field label="Email" error={errors.email} className="sm:col-span-2">{(p) => <Input {...p} name="email" type="email" defaultValue={person?.email ?? ""} />}</Field>
          <Field label="Date of birth" hint="Used to show age on profiles." error={errors.date_of_birth}>{(p) => <Input {...p} type="date" name="date_of_birth" defaultValue={person?.date_of_birth ?? ""} max={new Date().toISOString().slice(0, 10)} />}</Field>
          <Field label="Height (cm)" error={errors.height_cm}>{(p) => <Input {...p} name="height_cm" inputMode="numeric" defaultValue={person?.height_cm ? String(person.height_cm) : ""} placeholder="e.g. 168" />}</Field>
          <Field label="Education" className="sm:col-span-2" error={errors.education}>{(p) => <Input {...p} name="education" defaultValue={person?.education ?? ""} placeholder="e.g. B.Com, Mumbai University" />}</Field>
          <Field label="Skills & specializations" className="sm:col-span-2" hint="Comma separated, e.g. Emceeing, Brand promotion, Sampling, Registration desk" error={errors.skills}>{(p) => <Input {...p} name="skills" defaultValue={person?.skills ?? ""} />}</Field>
          <Field label="Professional description" className="sm:col-span-2" hint="Profile, personality, capabilities and professional background." error={errors.description}>{(p) => <Textarea {...p} name="description" rows={4} defaultValue={person?.description ?? ""} />}</Field>
          <Field label="Work experience" className="sm:col-span-2" hint="Previous events, brands, companies, assignments and relevant work." error={errors.work_experience}>{(p) => <Textarea {...p} name="work_experience" rows={5} defaultValue={person?.work_experience ?? ""} />}</Field>
          <Field label="Additional information" className="sm:col-span-2" hint="Special skills, qualifications or specific requirements." error={errors.additional_info}>{(p) => <Textarea {...p} name="additional_info" rows={3} defaultValue={person?.additional_info ?? ""} />}</Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" loading={pending}>{person ? "Save" : "Add person"}</Button>
        </div>
      </form>
    </Modal>
  );
}
