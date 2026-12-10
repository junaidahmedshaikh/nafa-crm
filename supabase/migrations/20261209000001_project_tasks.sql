-- NAFA Business OS — Project planning: extra project details, task groups, tasks and checklist templates.
-- Reuses: projects, profiles, fin_can_read_project (who may see AND work on a project's tasks), finance_audit (history).
-- Additive and safe to run twice.

alter type public.project_status add value if not exists 'on_hold';

alter table public.projects
  add column if not exists priority              text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  add column if not exists venue                 text not null default '',
  add column if not exists description           text not null default '',
  add column if not exists objectives            text not null default '',   -- objectives and expected deliverables
  add column if not exists internal_instructions text not null default '';

create table if not exists public.project_task_groups (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (length(btrim(name)) > 0),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists project_task_groups_project_idx on public.project_task_groups (project_id, position);

create table if not exists public.project_tasks (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  group_id      uuid references public.project_task_groups (id) on delete set null,
  depends_on_id uuid references public.project_tasks (id) on delete set null,
  title         text not null check (length(btrim(title)) > 0),
  description   text not null default '',
  status        text not null default 'todo' check (status in ('todo', 'in_progress', 'completed', 'blocked')),
  priority      text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  assigned_to   uuid references public.profiles (id) on delete set null,
  category      text not null default '',
  start_date    date,
  due_date      date,
  completed_at  timestamptz,
  notes         text not null default '',
  position      integer not null default 0,
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint project_tasks_dates check (due_date is null or start_date is null or due_date >= start_date)
);
create index if not exists project_tasks_project_idx on public.project_tasks (project_id, position);
create index if not exists project_tasks_assignee_idx on public.project_tasks (assigned_to);
create index if not exists project_tasks_group_idx on public.project_tasks (group_id);
create index if not exists project_tasks_depends_idx on public.project_tasks (depends_on_id);

create table if not exists public.task_templates (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(btrim(name)) > 0),
  groups     jsonb not null,   -- [{ "name": "...", "tasks": ["...", ...] }]
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists task_templates_name_uidx on public.task_templates (lower(btrim(name)));

-- completed_at follows the status; a task never moves project, and its group / dependency must be in the same project.
create or replace function public.project_tasks_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.project_id is distinct from old.project_id then raise exception 'PROJECT_IMMUTABLE' using errcode = '42501'; end if;
  if new.group_id is not null and not exists (select 1 from public.project_task_groups g where g.id = new.group_id and g.project_id = new.project_id) then
    raise exception 'WRONG_PROJECT' using errcode = '23514'; end if;
  if new.depends_on_id is not null and (new.depends_on_id = new.id
      or not exists (select 1 from public.project_tasks t where t.id = new.depends_on_id and t.project_id = new.project_id)) then
    raise exception 'WRONG_PROJECT' using errcode = '23514'; end if;
  new.completed_at := case when new.status = 'completed' then coalesce(case when tg_op = 'UPDATE' then old.completed_at end, now()) end;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists project_tasks_guard on public.project_tasks;
create trigger project_tasks_guard before insert or update on public.project_tasks for each row execute function public.project_tasks_guard();

drop trigger if exists project_tasks_audit on public.project_tasks;
create trigger project_tasks_audit after insert or update or delete on public.project_tasks for each row execute function public.fin_audit();
drop trigger if exists project_task_groups_audit on public.project_task_groups;
create trigger project_task_groups_audit after insert or update or delete on public.project_task_groups for each row execute function public.fin_audit();

-- Copies a template's groups and tasks into a project in one transaction. Invoker rights: RLS decides who may.
create or replace function public.apply_task_template(p_project uuid, p_template uuid) returns integer language plpgsql as $$
declare g record; v_group uuid; v_count integer := 0; v_added integer; v_pos integer; v_groups jsonb;
begin
  select groups into v_groups from public.task_templates where id = p_template;
  if not found then raise exception 'NOT_FOUND'; end if;
  select coalesce(max(position), 0) into v_pos from public.project_task_groups where project_id = p_project;
  for g in select x, ord from jsonb_array_elements(v_groups) with ordinality as t(x, ord) loop
    insert into public.project_task_groups (project_id, name, position) values (p_project, g.x->>'name', v_pos + g.ord) returning id into v_group;
    insert into public.project_tasks (project_id, group_id, title, position)
    select p_project, v_group, i.title, i.ord from jsonb_array_elements_text(g.x->'tasks') with ordinality as i(title, ord);
    get diagnostics v_added = row_count;
    v_count := v_count + v_added;
  end loop;
  return v_count;
end $$;
grant execute on function public.apply_task_template(uuid, uuid) to authenticated;

alter table public.project_task_groups enable row level security;
alter table public.project_tasks enable row level security;
alter table public.task_templates enable row level security;
revoke all on public.project_task_groups, public.project_tasks, public.task_templates from anon, authenticated;
grant select, insert, update, delete on public.project_task_groups, public.project_tasks to authenticated;
grant select, insert, delete on public.task_templates to authenticated;

drop policy if exists project_task_groups_all on public.project_task_groups;
create policy project_task_groups_all on public.project_task_groups for all to authenticated
  using (public.fin_can_read_project(project_id)) with check (public.fin_can_read_project(project_id));
drop policy if exists project_tasks_all on public.project_tasks;
create policy project_tasks_all on public.project_tasks for all to authenticated
  using (public.fin_can_read_project(project_id)) with check (public.fin_can_read_project(project_id));

drop policy if exists task_templates_select on public.task_templates;
create policy task_templates_select on public.task_templates for select to authenticated using ((select public.fin_any()));
drop policy if exists task_templates_insert on public.task_templates;
create policy task_templates_insert on public.task_templates for insert to authenticated with check ((select public.fin_any()));
drop policy if exists task_templates_delete on public.task_templates;
create policy task_templates_delete on public.task_templates for delete to authenticated
  using ((select public.fin_manage()) or created_by = (select auth.uid()));

-- Task history is visible to everyone on the project; the financial audit stays managers-only.
drop policy if exists finance_audit_tasks_select on public.finance_audit;
create policy finance_audit_tasks_select on public.finance_audit for select to authenticated
  using (table_name in ('project_tasks', 'project_task_groups')
    and public.fin_can_read_project((coalesce(new_row, old_row) ->> 'project_id')::uuid));

insert into public.task_templates (name, groups)
select 'Christmas decoration project', $json$[
  {"name":"Pre-Production Planning","tasks":["Confirm client requirements","Finalise decoration concept","Confirm scope of work","Finalise budget","Confirm project locations","Get client approval"]},
  {"name":"Procurement & Materials","tasks":["Arrange Christmas trees","Purchase warm-white fairy lights","Arrange star-shaped LED lights","Arrange Christmas garlands","Arrange decorative gift boxes","Arrange decorative props","Verify all materials before dispatch"]},
  {"name":"Logistics & Coordination","tasks":["Finalise installation schedule","Arrange transportation","Assign installation team","Coordinate with outlet managers","Confirm venue access and permissions"]},
  {"name":"Installation & Execution","tasks":["Install Christmas trees","Install rooftop fairy lights","Install star-shaped LED lights","Decorate bar counters and entry gates","Arrange decorative gift boxes","Complete final decoration inspection","Capture completion photographs"]},
  {"name":"Dismantling & Closure","tasks":["Schedule dismantling","Dismantle decorations","Collect reusable materials","Verify site handover","Complete project closure"]}
]$json$::jsonb
where not exists (select 1 from public.task_templates where lower(btrim(name)) = 'christmas decoration project');
