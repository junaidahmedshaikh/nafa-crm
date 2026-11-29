-- NAFA Business OS — Manpower: extra photographs per person (a small gallery beside the main profile photo).
--
-- Additive and idempotent. The main profile photo stays on manpower_people (photo_data_uri / photo_thumb_uri);
-- these are the additional pictures (full-length, close-up, event shots). The browser crops and shrinks each one first.

create table if not exists public.manpower_photos (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references public.manpower_people (id) on delete cascade,
  position   integer not null default 0,
  data_uri   text not null check (data_uri ~ '^data:image/(jpeg|png|webp);base64,' and length(data_uri) <= 300000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists manpower_photos_person_idx on public.manpower_photos (person_id, position);

-- At most 8 extra photos per person (the app checks first; this is the backstop).
create or replace function public.manpower_photos_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.manpower_photos where person_id = new.person_id) >= 8 then
    raise exception 'TOO_MANY_PHOTOS: a profile can have at most 8 extra photos' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists manpower_photos_guard on public.manpower_photos;
create trigger manpower_photos_guard before insert on public.manpower_photos for each row execute function public.manpower_photos_guard();

alter table public.manpower_photos enable row level security;
revoke all on public.manpower_photos from anon, authenticated;
grant select, insert, delete on public.manpower_photos to authenticated;

drop policy if exists manpower_photos_select on public.manpower_photos;
drop policy if exists manpower_photos_insert on public.manpower_photos;
drop policy if exists manpower_photos_delete on public.manpower_photos;
create policy manpower_photos_select on public.manpower_photos for select to authenticated using ((select public.fin_any()));
create policy manpower_photos_insert on public.manpower_photos for insert to authenticated with check ((select public.fin_any()));
create policy manpower_photos_delete on public.manpower_photos for delete to authenticated using ((select public.fin_any()));
