-- NAFA Business OS — Manpower profiles: photo and the details a client-ready profile needs.
--
-- Additive and idempotent. Nothing is dropped or rewritten: the old free-text "notes" column is left exactly as it is (no
-- longer shown or edited anywhere in the app), so no existing record loses data.
--
-- Photos are stored inline as small JPEG/PNG/WebP data URIs (the browser crops and shrinks them first), the same approach
-- as signatures and proposal images: no storage bucket to set up, protected by the table's row-level security.
--   photo_data_uri  full profile photo (portrait 3:4, shown on the profile and in PDFs)
--   photo_thumb_uri tiny square thumbnail (shown in lists, so list pages never download full photos)

alter table public.manpower_people
  add column if not exists photo_data_uri       text,
  add column if not exists photo_thumb_uri      text,
  add column if not exists date_of_birth        date,
  add column if not exists height_cm            integer,
  add column if not exists education            text not null default '',
  add column if not exists skills               text not null default '',
  add column if not exists description          text not null default '',
  add column if not exists work_experience      text not null default '',
  add column if not exists additional_info      text not null default '';

alter table public.manpower_people drop constraint if exists manpower_people_profile_chk;
alter table public.manpower_people add constraint manpower_people_profile_chk check (
  (photo_data_uri  is null or (photo_data_uri  ~ '^data:image/(jpeg|png|webp);base64,' and length(photo_data_uri)  <= 700000))
  and (photo_thumb_uri is null or (photo_thumb_uri ~ '^data:image/(jpeg|png|webp);base64,' and length(photo_thumb_uri) <= 60000))
  and (height_cm is null or height_cm between 100 and 250)
  and (date_of_birth is null or date_of_birth between date '1940-01-01' and date '2100-01-01')
);
