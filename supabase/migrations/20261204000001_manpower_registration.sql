-- NAFA Business OS — Manpower registration portal (public sign-up form -> the SAME central Manpower database).
--
-- Reuses manpower_people (no second profile table, so a person registered here is the person assigned to projects:
-- no duplicates). Adds registration fields, a verification status, an active flag, experience entries and documents.
-- Additive and idempotent; no existing record is changed except that every existing person is treated as "approved".
--
-- Files: résumés and ID proofs live in a PRIVATE Supabase Storage bucket ("manpower-docs"); the database keeps only the path.
-- Nothing is readable from the browser: documents are served by the app after it has checked the viewer's role, and the
-- ID proof is limited to admin / management / accounts.

-- ---------------------------------------------------------------------------
-- More categories
-- ---------------------------------------------------------------------------
alter table public.manpower_people drop constraint if exists manpower_people_category_check;
alter table public.manpower_people add constraint manpower_people_category_check check (category in (
  'hostess', 'promoter', 'freelancer', 'supervisor', 'volunteer', 'brand_ambassador', 'event_crew', 'registration_staff', 'production_crew', 'other'));

-- ---------------------------------------------------------------------------
-- Registration fields
-- ---------------------------------------------------------------------------
alter table public.manpower_people
  add column if not exists source                  text        not null default 'admin' check (source in ('admin', 'registration')),
  add column if not exists verification_status     text        not null default 'approved' check (verification_status in ('pending', 'approved', 'rejected')),
  add column if not exists is_active               boolean     not null default true,
  add column if not exists registered_at           timestamptz,
  add column if not exists consent_at              timestamptz,
  add column if not exists whatsapp                text        not null default '',
  add column if not exists area                    text        not null default '',
  add column if not exists address                 text        not null default '',
  add column if not exists weight_kg               numeric(5,1),
  add column if not exists occupation              text        not null default '',
  add column if not exists previous_agency         text        not null default '',
  add column if not exists preferred_work          text        not null default '',
  add column if not exists preferred_locations     text        not null default '',
  add column if not exists avail_corporate         boolean,
  add column if not exists avail_weddings          boolean,
  add column if not exists avail_brand_activation  boolean,
  add column if not exists avail_mall              boolean,
  add column if not exists avail_outdoor           boolean,
  add column if not exists expected_daily_salary   numeric(10,2),
  add column if not exists work_mode               text check (work_mode is null or work_mode in ('full_time', 'part_time', 'freelance', 'weekends')),
  add column if not exists willing_to_travel       boolean;

alter table public.manpower_people drop constraint if exists manpower_people_registration_chk;
alter table public.manpower_people add constraint manpower_people_registration_chk check (
  (weight_kg is null or weight_kg between 25 and 250) and (expected_daily_salary is null or expected_daily_salary >= 0));

create index if not exists manpower_people_verification_idx on public.manpower_people (verification_status) where deleted_at is null;

-- The old "notes" column is now the internal "Admin notes" (never shown to applicants or on client PDFs).

-- Only managers may approve / reject, switch active, or edit the admin notes.
create or replace function public.manpower_people_guard() returns trigger language plpgsql as $$
begin
  if new.deleted_at is distinct from old.deleted_at and not public.fin_manage() then
    raise exception 'NOT_AUTHORISED' using errcode = '42501';
  end if;
  if (new.verification_status is distinct from old.verification_status or new.is_active is distinct from old.is_active or new.notes is distinct from old.notes)
     and not public.fin_manage() then
    raise exception 'NOT_AUTHORISED' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Experience entries (many per person)
-- ---------------------------------------------------------------------------
create table if not exists public.manpower_experience (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references public.manpower_people (id) on delete cascade,
  position    integer not null default 0,
  event_name  text not null default '',
  event_type  text not null default '',
  role        text not null default '',
  duration    text not null default '',
  description text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists manpower_experience_person_idx on public.manpower_experience (person_id, position);

-- ---------------------------------------------------------------------------
-- Documents (résumé, ID proof) — metadata only; the file is in private storage
-- ---------------------------------------------------------------------------
create table if not exists public.manpower_documents (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null references public.manpower_people (id) on delete cascade,
  kind         text not null check (kind in ('resume', 'id_proof')),
  storage_path text not null,
  filename     text not null default '',
  content_type text not null default '',
  size_bytes   integer not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists manpower_documents_person_idx on public.manpower_documents (person_id);

alter table public.manpower_experience enable row level security;
alter table public.manpower_documents enable row level security;
revoke all on public.manpower_experience, public.manpower_documents from anon, authenticated;
grant select, insert, update, delete on public.manpower_experience to authenticated;
grant select, delete on public.manpower_documents to authenticated;

drop policy if exists manpower_experience_select on public.manpower_experience;
drop policy if exists manpower_experience_write on public.manpower_experience;
create policy manpower_experience_select on public.manpower_experience for select to authenticated using ((select public.fin_any()));
create policy manpower_experience_write on public.manpower_experience for all to authenticated
  using ((select public.fin_manage())) with check ((select public.fin_manage()));

-- Résumés: any finance role. ID proofs: admin / management / accounts only. Rows are created by the public form (service role).
drop policy if exists manpower_documents_select on public.manpower_documents;
drop policy if exists manpower_documents_delete on public.manpower_documents;
create policy manpower_documents_select on public.manpower_documents for select to authenticated
  using ((kind = 'resume' and (select public.fin_any())) or (kind = 'id_proof' and (select public.fin_manage())));
create policy manpower_documents_delete on public.manpower_documents for delete to authenticated using ((select public.fin_manage()));

-- ---------------------------------------------------------------------------
-- Private storage bucket (skipped where Supabase Storage is not installed, e.g. local test databases)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('manpower-docs', 'manpower-docs', false, 3145728, array['application/pdf', 'image/jpeg', 'image/png'])
    on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];
  end if;
end $$;
