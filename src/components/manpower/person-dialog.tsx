"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { MultiSelect } from "@/components/ui/multi-select";
import { GalleryUploader, type GalleryValue } from "@/components/manpower/gallery-uploader";
import { PhotoUploader, type PhotoValue } from "@/components/manpower/photo-uploader";
import { getPersonGallery, savePerson } from "@/lib/actions/manpower";
import { AVAILABILITY, AVAILABILITY_LABELS, CATEGORIES, CATEGORY_LABELS, WORK_MODES, categoryList, WORK_MODE_LABELS, heightParts } from "@/lib/manpower/calc";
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
  const [cats, setCats] = useState<string[]>(person ? categoryList(person) : defaultCategory ? [defaultCategory] : []);
  const [gallery, setGallery] = useState<GalleryValue>({ existing: [], added: [], removed: [] });
  const [galleryReady, setGalleryReady] = useState(!person);
  const close = () => { setErrors({}); setPhoto({ action: "keep", full: null, thumb: null }); setGallery({ existing: [], added: [], removed: [] }); onClose(); };

  // The extra photos are loaded when the form opens (they are not part of list pages).
  useEffect(() => {
    if (!open || !person) return;
    let live = true;
    void getPersonGallery(person.id).then((r) => {
      if (!live) return;
      if (r.ok) setGallery((g) => ({ ...g, existing: r.data.photos }));
      setGalleryReady(true);
    });
    return () => { live = false; };
  }, [open, person]);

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
            const r = await savePerson({ ...v, photo_action: photo.action, photo_data_uri: photo.full ?? undefined, photo_thumb_uri: photo.thumb ?? undefined, gallery_add: gallery.added, gallery_remove: gallery.removed, categories: cats } as never, person?.id);
            if (r.ok) { toast.success(person ? "Saved" : "Added to the Manpower database"); onSaved?.(r.data); close(); router.refresh(); }
            else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
          });
        }}
      >
        <PhotoUploader value={photo} onChange={setPhoto} personName={name} existingThumb={person?.photo_thumb_uri} error={errors.photo} />
        {galleryReady ? <GalleryUploader value={gallery} onChange={setGallery} error={errors.gallery} /> : <p className="text-xs text-muted">Loading photos…</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors.full_name}>{(p) => <Input {...p} name="full_name" defaultValue={person?.full_name ?? ""} autoComplete="off" onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Mobile number" required error={errors.mobile}>{(p) => <Input {...p} name="mobile" inputMode="tel" defaultValue={person?.mobile ?? ""} placeholder="10-digit mobile" autoComplete="off" />}</Field>
          <Field label="Work categories" required error={errors.categories} hint="Choose every role they work as">
            {(p) => <MultiSelect id={p.id} invalid={p["aria-invalid"]} ariaDescribedBy={p["aria-describedby"]} options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))} value={cats} onChange={setCats} placeholder="Select categories" />}
          </Field>
          <Field label="City / location" error={errors.city}>{(p) => <Input {...p} name="city" defaultValue={person?.city ?? ""} />}</Field>
          <Field label="Languages" hint="Comma separated, e.g. Hindi, English, Marathi" error={errors.languages}>{(p) => <Input {...p} name="languages" defaultValue={person?.languages?.join(", ") ?? ""} />}</Field>
          <Field label="Experience (years)" error={errors.experience_years}>{(p) => <Input {...p} name="experience_years" inputMode="decimal" defaultValue={person ? String(Number(person.experience_years)) : "0"} />}</Field>
          <Field label="Availability" error={errors.availability}>
            {(p) => <Select {...p} name="availability" defaultValue={person?.availability ?? "available"}>{AVAILABILITY.map((a) => <option key={a} value={a}>{AVAILABILITY_LABELS[a]}</option>)}</Select>}
          </Field>
          <Field label="Gender" error={errors.gender}>
            {(p) => <Select {...p} name="gender" defaultValue={person?.gender ?? ""}><option value="">—</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></Select>}
          </Field>
          <Field label="Alternate mobile" error={errors.alt_mobile}>{(p) => <Input {...p} name="alt_mobile" inputMode="tel" defaultValue={person?.alt_mobile ?? ""} />}</Field>
          <Field label="Email" error={errors.email} className="sm:col-span-2">{(p) => <Input {...p} name="email" type="email" defaultValue={person?.email ?? ""} />}</Field>
          <Field label="Date of birth" hint="Used to show age on profiles." error={errors.date_of_birth}>{(p) => <Input {...p} type="date" name="date_of_birth" defaultValue={person?.date_of_birth ?? ""} max={new Date().toISOString().slice(0, 10)} />}</Field>
          <Field label="Height" hint="In feet and inches, e.g. 5 ft 6 in" error={errors.height_ft}>
            {(p) => (
              <div className="flex items-center gap-2">
                <Input {...p} name="height_ft" inputMode="numeric" defaultValue={heightParts(person?.height_cm)?.feet ?? ""} placeholder="5" className="w-20" aria-label="Height, feet" /><span className="text-sm text-muted">ft</span>
                <Input name="height_in" inputMode="numeric" defaultValue={heightParts(person?.height_cm)?.inches ?? ""} placeholder="6" className="w-20" aria-label="Height, inches" /><span className="text-sm text-muted">in</span>
              </div>
            )}
          </Field>
          <Field label="Education" className="sm:col-span-2" error={errors.education}>{(p) => <Input {...p} name="education" defaultValue={person?.education ?? ""} placeholder="e.g. B.Com, Mumbai University" />}</Field>
          <Field label="Skills & specializations" className="sm:col-span-2" hint="Comma separated, e.g. Emceeing, Brand promotion, Sampling, Registration desk" error={errors.skills}>{(p) => <Input {...p} name="skills" defaultValue={person?.skills ?? ""} />}</Field>
          <h3 className="border-t border-border pt-4 text-sm font-semibold sm:col-span-2">Registration details</h3>
          <Field label="WhatsApp number" error={errors.whatsapp}>{(p) => <Input {...p} name="whatsapp" inputMode="tel" defaultValue={person?.whatsapp ?? ""} />}</Field>
          <Field label="Area / locality" error={errors.area}>{(p) => <Input {...p} name="area" defaultValue={person?.area ?? ""} />}</Field>
          <Field label="Full address" className="sm:col-span-2" error={errors.address}>{(p) => <Input {...p} name="address" defaultValue={person?.address ?? ""} />}</Field>
          <Field label="Weight (kg)" error={errors.weight_kg}>{(p) => <Input {...p} name="weight_kg" inputMode="decimal" defaultValue={person?.weight_kg ? String(Number(person.weight_kg)) : ""} />}</Field>
          <Field label="Current occupation" error={errors.occupation}>{(p) => <Input {...p} name="occupation" defaultValue={person?.occupation ?? ""} />}</Field>
          <Field label="Previous company / agency" className="sm:col-span-2" error={errors.previous_agency}>{(p) => <Input {...p} name="previous_agency" defaultValue={person?.previous_agency ?? ""} />}</Field>
          <Field label="Preferred work categories" error={errors.preferred_work}>{(p) => <Input {...p} name="preferred_work" defaultValue={person?.preferred_work ?? ""} />}</Field>
          <Field label="Preferred working locations" error={errors.preferred_locations}>{(p) => <Input {...p} name="preferred_locations" defaultValue={person?.preferred_locations ?? ""} />}</Field>
          {([["avail_corporate", "Available for corporate events"], ["avail_weddings", "Available for weddings"], ["avail_brand_activation", "Available for brand activations"], ["avail_mall", "Available for mall promotions"], ["avail_outdoor", "Available for outdoor events"], ["willing_to_travel", "Willing to travel"]] as const).map(([k, label]) => (
            <Field key={k} label={label}>{(p) => <Select {...p} name={k} defaultValue={person?.[k] === true ? "yes" : person?.[k] === false ? "no" : ""}><option value="">Not answered</option><option value="yes">Yes</option><option value="no">No</option></Select>}</Field>
          ))}
          <Field label="Expected daily payment (₹)" hint="Internal — never shown on client PDFs" error={errors.expected_daily_salary}>{(p) => <Input {...p} name="expected_daily_salary" inputMode="decimal" defaultValue={person?.expected_daily_salary ? String(Number(person.expected_daily_salary)) : ""} />}</Field>
          <Field label="Availability type" error={errors.work_mode}>{(p) => <Select {...p} name="work_mode" defaultValue={person?.work_mode ?? ""}><option value="">Not answered</option>{WORK_MODES.map((m) => <option key={m} value={m}>{WORK_MODE_LABELS[m]}</option>)}</Select>}</Field>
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
