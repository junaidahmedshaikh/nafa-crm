"use client";

import { useRef, useState } from "react";
import { CheckCircle2, FileText, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { MultiSelect } from "@/components/ui/multi-select";
import { GalleryUploader, type GalleryValue } from "@/components/manpower/gallery-uploader";
import { PhotoUploader, type PhotoValue } from "@/components/manpower/photo-uploader";
import { CATEGORIES, CATEGORY_LABELS, WORK_MODES, WORK_MODE_LABELS, ageFrom } from "@/lib/manpower/calc";
import { REG_LIMITS } from "@/lib/manpower/registration";
import { cn } from "@/lib/utils";

const INITIAL = {
  full_name: "", date_of_birth: "", gender: "", mobile: "", whatsapp: "", email: "", area: "", city: "", address: "",
  height_ft: "", height_in: "", languages: "", education: "", experience_years: "", work_experience: "",
  preferred_work: "", preferred_locations: "", work_mode: "",
  avail_corporate: "", avail_weddings: "", avail_brand_activation: "", avail_mall: "", avail_outdoor: "", willing_to_travel: "",
};
type FormState = typeof INITIAL;

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-border bg-surface p-5 sm:p-6">
      <legend className="sr-only">{title}</legend>
      <div className="mb-4"><h2 className="text-base font-semibold tracking-tight">{title}</h2>{description && <p className="mt-0.5 text-xs text-muted">{description}</p>}</div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function YesNo({ label, name, value, onChange, error }: { label: string; name: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="space-y-1.5">
      <p className="text-[13px] font-medium">{label}<span className="ml-0.5 text-danger" aria-hidden>*</span></p>
      <div className="flex gap-2">
        {["yes", "no"].map((v) => (
          <label key={v} className={cn("flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md border text-sm font-medium transition-colors", value === v ? "border-foreground bg-foreground text-background" : "border-border-strong hover:bg-surface-muted")}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />{v === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}

function FilePick({ label, hint, accept, file, onFile, error, required }: { label: string; hint: string; accept: string; file: File | null; onFile: (f: File | null) => void; error?: string; required?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1.5">
      <p className="text-[13px] font-medium">{label}{required && <span className="ml-0.5 text-danger" aria-hidden>*</span>}</p>
      <input ref={ref} type="file" accept={accept} className="sr-only" aria-label={label} onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      <div className="flex items-center gap-2 rounded-md border border-dashed border-border-strong p-3">
        {file ? <FileText className="h-5 w-5 shrink-0 text-muted" aria-hidden /> : <Upload className="h-5 w-5 shrink-0 text-muted" aria-hidden />}
        <span className="min-w-0 flex-1 truncate text-sm">{file ? file.name : <span className="text-muted">{hint}</span>}</span>
        {file ? <Button size="sm" variant="ghost" onClick={() => { onFile(null); if (ref.current) ref.current.value = ""; }} aria-label={`Remove ${label}`}><Trash2 className="h-4 w-4" /></Button> : <Button size="sm" onClick={() => ref.current?.click()}>Choose file</Button>}
      </div>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** The public registration form. Everything is re-validated on the server; this only guides people and shows the server's messages. */
export function RegistrationForm() {
  const [f, setF] = useState<FormState>(INITIAL);
  const [photo, setPhoto] = useState<PhotoValue>({ action: "keep", full: null, thumb: null });
  const [fullLength, setFullLength] = useState<GalleryValue>({ existing: [], added: [], removed: [] });
  const [resume, setResume] = useState<File | null>(null);
  const [idProof, setIdProof] = useState<File | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [startedAt] = useState(() => Date.now());
  const [today] = useState(() => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10));
  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setYn = (k: keyof FormState) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const age = ageFrom(f.date_of_birth, today);
  const err = (k: string) => errors[k];

  function fileProblem(file: File | null, kind: "resume" | "id"): string | null {
    if (!file) return null;
    const max = kind === "resume" ? REG_LIMITS.maxResumeBytes : REG_LIMITS.maxIdBytes;
    if (file.size > max) return `This file is larger than ${Math.round(max / 1048576)} MB.`;
    return /\.(pdf|jpe?g|png)$/i.test(file.name) ? null : `The ${kind === "resume" ? "résumé" : "ID proof"} must be a PDF, JPG or PNG file.`;
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!photo.full || !photo.thumb) local.photo = "A profile photograph is required";
    const rp = fileProblem(resume, "resume"); if (rp) local.resume = rp;
    const ip = fileProblem(idProof, "id"); if (ip) local.id_proof = ip;
    if (!categories.length) local.categories = "Choose at least one work category";
    if (!consent) local.consent = "You must agree to continue";
    for (const k of ["avail_corporate", "avail_weddings", "avail_brand_activation", "avail_mall", "avail_outdoor", "willing_to_travel"] as const) if (!f[k]) local[k] = "Please choose Yes or No";
    if (Object.keys(local).length) { setErrors(local); setBanner("Please complete the highlighted fields."); document.querySelector('[role="alert"]')?.scrollIntoView({ block: "center", behavior: "smooth" }); return; }

    setBusy(true); setErrors({}); setBanner("");
    const body = new FormData();
    const honeypot = (e.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    body.set("data", JSON.stringify({
      ...f, categories, consent,
      photo_full: photo.full, photo_thumb: photo.thumb, full_length_photo: fullLength.added[0] ?? null, started_at: startedAt, website: honeypot,
    }));
    if (resume) body.set("resume", resume);
    if (idProof) body.set("id_proof", idProof);
    try {
      const res = await fetch("/api/manpower-registration", { method: "POST", body });
      const out = (await res.json().catch(() => null)) as { ok: boolean; code?: string; error?: string; fieldErrors?: Record<string, string> } | null;
      if (out?.ok) { setDone(out.code ?? ""); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      setErrors(out?.fieldErrors ?? {});
      setBanner(out?.error ?? "Something went wrong. Please check your connection and try again.");
    } catch { setBanner("We could not reach the server. Please check your connection and try again."); }
    finally { setBusy(false); }
  }

  if (done !== null) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center" role="status">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success" aria-hidden />
        <h2 className="mt-4 text-xl font-semibold">Thank you for registering!</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">Your profile has been submitted to NAFA Events &amp; Activations. Our team will review it and get in touch when there is a suitable opportunity.</p>
        {done && done !== "MP-0000" && <p className="mt-4 text-sm">Your reference number: <strong className="tabular-nums">{done}</strong></p>}
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-5">
      {/* Honeypot: invisible to people, tempting to bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>

      <Section title="Personal details">
        <Field label="Full name" required error={err("full_name")} className="sm:col-span-2">{(p) => <Input {...p} value={f.full_name} onChange={set("full_name")} autoComplete="name" />}</Field>
        <Field label="Date of birth" required error={err("date_of_birth")} hint={age !== null ? `Age: ${age} years` : "Your age is calculated automatically"}>{(p) => <Input {...p} type="date" value={f.date_of_birth} onChange={set("date_of_birth")} max={today} autoComplete="bday" />}</Field>
        <Field label="Gender" required error={err("gender")}>{(p) => <Select {...p} value={f.gender} onChange={set("gender")}><option value="">Select…</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></Select>}</Field>
        <Field label="Mobile number" required error={err("mobile")}>{(p) => <Input {...p} type="tel" inputMode="tel" value={f.mobile} onChange={set("mobile")} placeholder="10-digit number" autoComplete="tel-national" />}</Field>
        <Field label="WhatsApp number" error={err("whatsapp")} hint="Leave blank if the same as mobile">{(p) => <Input {...p} type="tel" inputMode="tel" value={f.whatsapp} onChange={set("whatsapp")} />}</Field>
        <Field label="Email address (optional)" error={err("email")} className="sm:col-span-2">{(p) => <Input {...p} type="email" value={f.email} onChange={set("email")} autoComplete="email" />}</Field>
        <Field label="Current location / area" error={err("area")}>{(p) => <Input {...p} value={f.area} onChange={set("area")} placeholder="e.g. Andheri West" />}</Field>
        <Field label="City" required error={err("city")}>{(p) => <Input {...p} value={f.city} onChange={set("city")} autoComplete="address-level2" />}</Field>
        <Field label="Full address (optional)" error={err("address")} className="sm:col-span-2">{(p) => <Textarea {...p} rows={2} value={f.address} onChange={set("address")} autoComplete="street-address" />}</Field>
      </Section>

      <Section title="Professional details">
        <Field label="Work category" required error={err("categories")} hint="You can choose more than one" className="sm:col-span-2">{(p) => <MultiSelect id={p.id} invalid={p["aria-invalid"]} ariaDescribedBy={p["aria-describedby"]} options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))} value={categories} onChange={setCategories} placeholder="Select your work categories" />}</Field>
        <Field label="Total work experience (years)" error={err("experience_years")}>{(p) => <Input {...p} inputMode="decimal" value={f.experience_years} onChange={set("experience_years")} placeholder="0" />}</Field>
        <Field label="Height" error={err("height_ft")} hint="In feet and inches">
          {(p) => (
            <div className="flex items-center gap-2">
              <Input {...p} inputMode="numeric" value={f.height_ft} onChange={set("height_ft")} placeholder="5" className="w-20" aria-label="Height, feet" /><span className="text-sm text-muted">ft</span>
              <Input inputMode="numeric" value={f.height_in} onChange={set("height_in")} placeholder="6" className="w-20" aria-label="Height, inches" /><span className="text-sm text-muted">in</span>
            </div>
          )}
        </Field>
        <Field label="Languages known" required error={err("languages")} hint="Comma separated, e.g. Hindi, English, Marathi" className="sm:col-span-2">{(p) => <Input {...p} value={f.languages} onChange={set("languages")} />}</Field>
        <Field label="Educational qualification" error={err("education")}>{(p) => <Input {...p} value={f.education} onChange={set("education")} placeholder="e.g. B.Com" />}</Field>
      </Section>

      <Section title="Work experience">
        <Field label="Work experience" error={err("work_experience")} hint="Events, brands, companies and your role: write it in your own words" className="sm:col-span-2">
          {(p) => <Textarea {...p} rows={6} value={f.work_experience} onChange={set("work_experience")} placeholder="e.g. Auto Expo 2025, hostess for 3 days. Brand activation for a beverage company, sampling and registration." maxLength={6000} />}
        </Field>
      </Section>

      <Section title="Availability & preferences">
        <Field label="Preferred work categories" error={err("preferred_work")} hint="e.g. Registration desk, Sampling, Emceeing">{(p) => <Input {...p} value={f.preferred_work} onChange={set("preferred_work")} />}</Field>
        <Field label="Preferred working locations" error={err("preferred_locations")} hint="e.g. Mumbai, Pune, Thane">{(p) => <Input {...p} value={f.preferred_locations} onChange={set("preferred_locations")} />}</Field>
        <YesNo label="Available for corporate events" name="avail_corporate" value={f.avail_corporate} onChange={setYn("avail_corporate")} error={err("avail_corporate")} />
        <YesNo label="Available for weddings" name="avail_weddings" value={f.avail_weddings} onChange={setYn("avail_weddings")} error={err("avail_weddings")} />
        <YesNo label="Available for brand activations" name="avail_brand_activation" value={f.avail_brand_activation} onChange={setYn("avail_brand_activation")} error={err("avail_brand_activation")} />
        <YesNo label="Available for mall promotions" name="avail_mall" value={f.avail_mall} onChange={setYn("avail_mall")} error={err("avail_mall")} />
        <YesNo label="Available for outdoor events" name="avail_outdoor" value={f.avail_outdoor} onChange={setYn("avail_outdoor")} error={err("avail_outdoor")} />
        <YesNo label="Willing to travel" name="willing_to_travel" value={f.willing_to_travel} onChange={setYn("willing_to_travel")} error={err("willing_to_travel")} />
        <Field label="Availability" required error={err("work_mode")}>{(p) => <Select {...p} value={f.work_mode} onChange={set("work_mode")}><option value="">Select…</option>{WORK_MODES.map((m) => <option key={m} value={m}>{WORK_MODE_LABELS[m]}</option>)}</Select>}</Field>
      </Section>

      <Section title="Uploads" description="Photos are cropped to a portrait automatically. Documents are stored securely and seen only by authorised NAFA staff.">
        <div className="space-y-4 sm:col-span-2">
          <PhotoUploader value={photo} onChange={setPhoto} personName={f.full_name} error={err("photo")} />
          <GalleryUploader value={fullLength} onChange={setFullLength} max={1} title="Full-length photograph (optional)" hint="A standing, full-length photo helps us place you faster." />
        </div>
        <FilePick label="Résumé (optional)" hint="PDF, JPG or PNG, up to 2 MB" accept="application/pdf,image/jpeg,image/png" file={resume} onFile={setResume} error={err("resume")} />
        <FilePick label="ID proof (optional)" hint="PDF, JPG or PNG, up to 2 MB — private to NAFA admins" accept="application/pdf,image/jpeg,image/png" file={idProof} onFile={setIdProof} error={err("id_proof")} />
      </Section>

      <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
        <h2 className="mb-3 text-base font-semibold tracking-tight">Consent</h2>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-describedby={err("consent") ? "consent-error" : undefined} />
          <span>I agree to share my information with NAFA Events &amp; Activations for manpower registration and potential event work opportunities.</span>
        </label>
        {err("consent") && <p id="consent-error" role="alert" className="mt-2 text-xs text-danger">{err("consent")}</p>}
      </div>

      {banner && <p role="alert" className="rounded-md border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">{banner}</p>}
      <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">Submit registration</Button>
    </form>
  );
}
