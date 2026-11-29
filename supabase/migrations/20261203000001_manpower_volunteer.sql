-- NAFA Business OS — Manpower: add "volunteer" as a category.
-- Additive: widens the allowed list only; no existing row changes. Safe to run more than once.

alter table public.manpower_people drop constraint if exists manpower_people_category_check;
alter table public.manpower_people add constraint manpower_people_category_check
  check (category in ('hostess', 'promoter', 'freelancer', 'supervisor', 'volunteer', 'other'));
