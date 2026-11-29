-- NAFA Business OS — Manpower: one person, several work categories.
--
-- A person can work in several roles (Hostess, Usher, Model ...), so categories becomes a list. The old single "category"
-- column stays and always mirrors the FIRST category, so everything that already reads it (lists, project assignment roles,
-- client PDFs) keeps working unchanged. Additive and idempotent; existing people are given their current category as their list.

alter table public.manpower_people drop constraint if exists manpower_people_category_check;
alter table public.manpower_people add constraint manpower_people_category_check check (category in (
  'hostess', 'volunteer', 'promoter', 'brand_ambassador', 'event_coordinator', 'supervisor', 'registration_staff', 'event_crew', 'production_crew',
  'backstage_crew', 'hospitality_staff', 'usher', 'model', 'freelancer', 'other'));

alter table public.manpower_people add column if not exists categories text[] not null default '{}';

update public.manpower_people set categories = array[category] where cardinality(categories) = 0;

alter table public.manpower_people drop constraint if exists manpower_people_categories_chk;
alter table public.manpower_people add constraint manpower_people_categories_chk check (
  categories <@ array['hostess', 'volunteer', 'promoter', 'brand_ambassador', 'event_coordinator', 'supervisor', 'registration_staff', 'event_crew', 'production_crew',
                      'backstage_crew', 'hospitality_staff', 'usher', 'model', 'freelancer', 'other']::text[]
  and cardinality(categories) <= 15);

create index if not exists manpower_people_categories_idx on public.manpower_people using gin (categories);
create index if not exists manpower_people_area_idx on public.manpower_people (lower(area)) where deleted_at is null;

-- Keep the two columns in step whichever way a row is written: the list wins when given, otherwise the single category seeds it.
create or replace function public.manpower_people_sync_category() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.categories = old.categories and new.category is distinct from old.category then
    new.categories := array[new.category];          -- only the single category was changed: it replaces the list
  elsif cardinality(new.categories) > 0 then
    new.category := new.categories[1];
  else
    new.categories := array[new.category];
  end if;
  return new;
end $$;
drop trigger if exists manpower_people_sync_category on public.manpower_people;
create trigger manpower_people_sync_category before insert or update of category, categories on public.manpower_people
  for each row execute function public.manpower_people_sync_category();
