-- NAFA Business OS — Manpower: one central database of people, assigned to projects.
--
-- Reuses: projects, project_team, profiles, the finance roles (fin_role / fin_manage / fin_can_read_project).
-- Adds:   manpower_people        the ONE central register (hostesses, promoters, freelancers, supervisors ...)
--         manpower_assignments   a person on a project: role, rate, dates, shift, reporting details, confirmation
--         manpower_attendance    one row per assignment per day
--         manpower_payments      advances and payments (never deleted, only voided)
--         projects.manpower_required / manpower_budget
--
-- Everything a person has ever done (assignment history, attendance, payments) is read from these same tables, so a
-- project's manpower tab and the central profile can never disagree. Nothing existing is changed or removed.
--
-- Access
--   * Anyone with a finance role can read the central register and add people.
--   * Admin / management / accounts manage everything. Project managers and operations staff can assign people and
--     mark attendance on the projects they are on the team of.
--   * Payments are recorded by admin / management / accounts only.

alter table public.projects
  add column manpower_required integer       not null default 0 check (manpower_required >= 0),
  add column manpower_budget   numeric(14,2) not null default 0 check (manpower_budget >= 0);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function public.man_can_write_project(p_project uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return public.fin_manage() or (
    coalesce(public.fin_role(), 'none') in ('project_manager', 'operations')
    and exists (select 1 from public.project_team t where t.project_id = p_project and t.user_id = auth.uid())
  );
end $$;

-- ---------------------------------------------------------------------------
-- Central register
-- ---------------------------------------------------------------------------
create table public.manpower_people (
  id                 uuid primary key default gen_random_uuid(),
  code               bigint generated always as identity,
  full_name          text not null check (length(btrim(full_name)) > 0),
  mobile             text not null default '',
  alt_mobile         text not null default '',
  email              text not null default '',
  category           text not null default 'hostess' check (category in ('hostess', 'promoter', 'freelancer', 'supervisor', 'other')),
  gender             text not null default '',
  city               text not null default '',
  languages          text[] not null default '{}',
  experience_years   numeric(4,1) not null default 0 check (experience_years >= 0),
  default_daily_rate numeric(10,2) not null default 0 check (default_daily_rate >= 0),
  availability       text not null default 'available' check (availability in ('available', 'limited', 'unavailable')),
  notes              text not null default '',
  created_by         uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  deleted_by         uuid references public.profiles (id) on delete set null
);
-- A mobile number identifies one person (digits only, stored normalised by the app).
create unique index manpower_people_mobile_uidx on public.manpower_people (mobile) where mobile <> '' and deleted_at is null;
create index manpower_people_category_idx on public.manpower_people (category) where deleted_at is null;
create index manpower_people_city_idx on public.manpower_people (lower(city)) where deleted_at is null;
create trigger manpower_people_updated_at before update on public.manpower_people for each row execute function public.set_updated_at();

-- Only managers may delete (soft) or restore a person.
create function public.manpower_people_guard() returns trigger language plpgsql as $$
begin
  if new.deleted_at is distinct from old.deleted_at and not public.fin_manage() then
    raise exception 'NOT_AUTHORISED' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger manpower_people_guard before update on public.manpower_people for each row execute function public.manpower_people_guard();

-- ---------------------------------------------------------------------------
-- Project assignments
-- ---------------------------------------------------------------------------
create table public.manpower_assignments (
  id                      uuid primary key default gen_random_uuid(),
  project_id              uuid not null references public.projects (id) on delete cascade,
  person_id               uuid not null references public.manpower_people (id) on delete restrict,
  role                    text not null check (length(btrim(role)) > 0),
  daily_rate              numeric(10,2) not null check (daily_rate >= 0),
  start_date              date not null,
  end_date                date not null,
  shift_start             time,
  shift_end               time,
  reporting_location      text not null default '',
  reporting_time          time,
  instructions            text not null default '',
  status                  text not null default 'pending' check (status in ('pending', 'confirmed', 'declined', 'replaced', 'removed')),
  replaces_assignment_id  uuid references public.manpower_assignments (id) on delete set null,
  created_by              uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint manpower_assignment_dates check (end_date >= start_date),
  constraint manpower_assignment_shift check (shift_start is null or shift_end is null or shift_end <> shift_start)
);
-- A person is on a project once at a time; replaced / declined / removed rows stay as history.
create unique index manpower_assignments_active_uidx on public.manpower_assignments (project_id, person_id) where status in ('pending', 'confirmed');
create index manpower_assignments_project_idx on public.manpower_assignments (project_id);
create index manpower_assignments_person_idx on public.manpower_assignments (person_id, start_date, end_date);
create trigger manpower_assignments_updated_at before update on public.manpower_assignments for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Attendance (one row per assignment per working day)
-- ---------------------------------------------------------------------------
create table public.manpower_attendance (
  assignment_id uuid not null references public.manpower_assignments (id) on delete cascade,
  work_date     date not null,
  status        text not null check (status in ('present', 'absent', 'late', 'half_day')),
  check_in      time,
  check_out     time,
  notes         text not null default '',
  marked_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  marked_at     timestamptz not null default now(),
  primary key (assignment_id, work_date)
);
create index manpower_attendance_date_idx on public.manpower_attendance (work_date);

create function public.manpower_attendance_guard() returns trigger language plpgsql set search_path = '' as $$
declare a public.manpower_assignments;
begin
  select * into a from public.manpower_assignments where id = new.assignment_id;
  if not found then raise exception 'ASSIGNMENT_NOT_FOUND' using errcode = '23503'; end if;
  if new.work_date < a.start_date or new.work_date > a.end_date then
    raise exception 'DATE_OUTSIDE_ASSIGNMENT: attendance must fall within the assignment dates' using errcode = '23514';
  end if;
  if a.status in ('declined', 'replaced', 'removed') then
    raise exception 'ASSIGNMENT_CLOSED: this assignment is no longer active' using errcode = '23514';
  end if;
  new.marked_by := auth.uid();
  new.marked_at := now();
  return new;
end $$;
create trigger manpower_attendance_guard before insert or update on public.manpower_attendance for each row execute function public.manpower_attendance_guard();

-- ---------------------------------------------------------------------------
-- Payments (advances and payments). Never deleted; a wrong one is voided and re-entered.
-- ---------------------------------------------------------------------------
create table public.manpower_payments (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.manpower_assignments (id) on delete restrict,
  kind          text not null default 'payment' check (kind in ('advance', 'payment')),
  amount        numeric(12,2) not null check (amount > 0),
  paid_on       date not null default ((now() at time zone 'Asia/Kolkata')::date),
  method        text not null default 'cash',
  reference     text not null default '',
  notes         text not null default '',
  voided_at     timestamptz,
  voided_by     uuid references public.profiles (id) on delete set null,
  voided_reason text,
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint manpower_payments_void check ((voided_at is null) = (voided_reason is null))
);
create index manpower_payments_assignment_idx on public.manpower_payments (assignment_id) where voided_at is null;

create function public.manpower_payments_guard() returns trigger language plpgsql set search_path = '' as $$
declare a public.manpower_assignments; paid numeric; cap numeric;
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - array['voided_at', 'voided_by', 'voided_reason']) is distinct from (to_jsonb(old) - array['voided_at', 'voided_by', 'voided_reason']) then
      raise exception 'PAYMENT_IMMUTABLE: payments can only be voided' using errcode = '23514';
    end if;
    if old.voided_at is not null and new.voided_at is null then
      raise exception 'PAYMENT_IMMUTABLE: a voided payment cannot be restored' using errcode = '23514';
    end if;
    if new.voided_at is not null and old.voided_at is null then new.voided_by := auth.uid(); end if;
    return new;
  end if;
  select * into a from public.manpower_assignments where id = new.assignment_id;
  if not found then raise exception 'ASSIGNMENT_NOT_FOUND' using errcode = '23503'; end if;
  -- Paying more than the person could possibly have earned (rate x every day of the assignment) is always a mistake.
  select coalesce(sum(p.amount), 0) into paid from public.manpower_payments p where p.assignment_id = new.assignment_id and p.voided_at is null;
  cap := a.daily_rate * (a.end_date - a.start_date + 1);
  if paid + new.amount > cap then
    raise exception 'PAYMENT_EXCEEDS_ASSIGNMENT: total payments would be more than the assignment is worth (%)', cap using errcode = '23514';
  end if;
  return new;
end $$;
create trigger manpower_payments_guard before insert or update on public.manpower_payments for each row execute function public.manpower_payments_guard();

-- ---------------------------------------------------------------------------
-- Double-booking check across ALL projects (security definer: a project manager must see that someone is booked
-- elsewhere even on a project they are not on; only project name and dates are returned).
-- ---------------------------------------------------------------------------
create function public.manpower_conflicts(
  p_person_ids uuid[], p_start date, p_end date, p_shift_start time, p_shift_end time, p_exclude_assignment uuid default null
) returns table (person_id uuid, assignment_id uuid, project_id uuid, project_name text, start_date date, end_date date, shift_start time, shift_end time)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.fin_any() then raise exception 'NOT_AUTHORISED' using errcode = '42501'; end if;
  return query
    select a.person_id, a.id, a.project_id, pr.name, a.start_date, a.end_date, a.shift_start, a.shift_end
    from public.manpower_assignments a
    join public.projects pr on pr.id = a.project_id and pr.deleted_at is null and pr.status <> 'cancelled'
    where a.person_id = any (p_person_ids)
      and a.status in ('pending', 'confirmed')
      and a.start_date <= p_end and a.end_date >= p_start
      and (p_exclude_assignment is null or a.id <> p_exclude_assignment)
      -- Same day with clearly separate shifts (e.g. 09-13 and 14-18) is not a clash; unknown shifts count as clashing.
      and not (
        p_shift_start is not null and p_shift_end is not null and a.shift_start is not null and a.shift_end is not null
        and p_shift_start < p_shift_end and a.shift_start < a.shift_end
        and (p_shift_end <= a.shift_start or a.shift_end <= p_shift_start)
      );
end $$;
revoke all on function public.manpower_conflicts(uuid[], date, date, time, time, uuid) from public, anon;
grant execute on function public.manpower_conflicts(uuid[], date, date, time, time, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.manpower_people enable row level security;
alter table public.manpower_assignments enable row level security;
alter table public.manpower_attendance enable row level security;
alter table public.manpower_payments enable row level security;

revoke all on public.manpower_people, public.manpower_assignments, public.manpower_attendance, public.manpower_payments from anon, authenticated;
grant select, insert, update on public.manpower_people, public.manpower_assignments, public.manpower_attendance, public.manpower_payments to authenticated;
revoke all on function public.man_can_write_project(uuid) from public, anon;
grant execute on function public.man_can_write_project(uuid) to authenticated;

create policy manpower_people_select on public.manpower_people for select to authenticated
  using ((select public.fin_any()) and (deleted_at is null or (select public.fin_manage())));
create policy manpower_people_insert on public.manpower_people for insert to authenticated with check ((select public.fin_any()));
create policy manpower_people_update on public.manpower_people for update to authenticated
  using ((select public.fin_any())) with check ((select public.fin_any()));

create policy manpower_assignments_select on public.manpower_assignments for select to authenticated using ((select public.fin_can_read_project(project_id)));
create policy manpower_assignments_insert on public.manpower_assignments for insert to authenticated with check ((select public.man_can_write_project(project_id)));
create policy manpower_assignments_update on public.manpower_assignments for update to authenticated
  using ((select public.man_can_write_project(project_id))) with check ((select public.man_can_write_project(project_id)));

create policy manpower_attendance_select on public.manpower_attendance for select to authenticated
  using (exists (select 1 from public.manpower_assignments a where a.id = assignment_id and (select public.fin_can_read_project(a.project_id))));
create policy manpower_attendance_insert on public.manpower_attendance for insert to authenticated
  with check (exists (select 1 from public.manpower_assignments a where a.id = assignment_id and (select public.man_can_write_project(a.project_id))));
create policy manpower_attendance_update on public.manpower_attendance for update to authenticated
  using (exists (select 1 from public.manpower_assignments a where a.id = assignment_id and (select public.man_can_write_project(a.project_id))))
  with check (exists (select 1 from public.manpower_assignments a where a.id = assignment_id and (select public.man_can_write_project(a.project_id))));

-- Money is visible to, and recorded by, finance managers only.
create policy manpower_payments_select on public.manpower_payments for select to authenticated using ((select public.fin_manage()));
create policy manpower_payments_insert on public.manpower_payments for insert to authenticated with check ((select public.fin_manage()));
create policy manpower_payments_update on public.manpower_payments for update to authenticated
  using ((select public.fin_manage())) with check ((select public.fin_manage()));
