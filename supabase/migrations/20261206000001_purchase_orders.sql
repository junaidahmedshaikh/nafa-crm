-- NAFA Business OS — Purchase Orders (PO) module.
-- A PO is a standalone document linked (optionally) to a CRM lead / company / contact, a project and a vendor. Money is
-- calculated by the app with the same engine as quotations and invoices (GST is optional: "none" unless chosen).
-- Reuses document_activity / document_emails for history, so the enum gains one value. Additive and safe to run twice.

alter type public.document_type add value if not exists 'purchase_order';

create sequence if not exists public.purchase_order_seq start with 13;

create table if not exists public.purchase_orders (
  id                      uuid primary key default gen_random_uuid(),
  po_number               text not null unique
    default ('NAFA-PO-' || to_char((now() at time zone 'Asia/Kolkata'), 'YY') || '-' || lpad(nextval('public.purchase_order_seq')::text, 3, '0')),
  reference_number        text not null default '',          -- the client's PO number, or any internal reference
  status                  text not null default 'draft'
    check (status in ('draft', 'pending_approval', 'approved', 'sent', 'acknowledged', 'in_progress', 'completed', 'cancelled')),
  po_date                 date not null default ((now() at time zone 'Asia/Kolkata')::date),
  delivery_date           date,
  valid_until             date,
  project_name            text not null default '',          -- project / campaign name as printed
  project_id              uuid references public.projects (id) on delete set null,
  lead_id                 uuid references public.leads (id) on delete set null,
  company_id              uuid references public.companies (id) on delete set null,
  contact_id              uuid references public.contacts (id) on delete set null,
  vendor_id               uuid references public.vendors (id) on delete set null,
  vendor_name             text not null default '',
  vendor_contact          text not null default '',
  vendor_address          text not null default '',
  vendor_email            text not null default '',
  vendor_phone            text not null default '',
  vendor_gstin            text not null default '',
  client_name             text not null default '',
  client_company          text not null default '',
  client_address          text not null default '',
  client_email            text not null default '',
  client_phone            text not null default '',
  client_gstin            text not null default '',
  config                  jsonb not null default '{}'::jsonb,
  subtotal                numeric(14, 2) not null default 0,
  discount_total          numeric(14, 2) not null default 0,
  taxable_value           numeric(14, 2) not null default 0,
  cgst                    numeric(14, 2) not null default 0,
  sgst                    numeric(14, 2) not null default 0,
  igst                    numeric(14, 2) not null default 0,
  other_charges           numeric(14, 2) not null default 0,
  round_off               numeric(14, 2) not null default 0,
  grand_total             numeric(14, 2) not null default 0,
  payment_terms           text not null default '',
  delivery_terms          text not null default '',
  scope_of_work           text not null default '',
  additional_requirements text not null default '',
  cancellation_terms      text not null default '',
  notes                   text not null default '',
  sent_at                 timestamptz,
  sent_to                 text,
  created_by              uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists purchase_orders_status_idx on public.purchase_orders (status);
create index if not exists purchase_orders_project_idx on public.purchase_orders (project_id);
create index if not exists purchase_orders_vendor_idx on public.purchase_orders (vendor_id);
create index if not exists purchase_orders_company_idx on public.purchase_orders (company_id);
create index if not exists purchase_orders_created_idx on public.purchase_orders (created_at desc);

create table if not exists public.purchase_order_items (
  id                uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders (id) on delete cascade,
  position          integer not null,
  description       text not null check (length(btrim(description)) > 0),
  notes             text,
  unit              text not null default '',
  qty               numeric(14, 3) not null check (qty > 0),
  rate              numeric(14, 2) not null check (rate >= 0),
  discount_type     text check (discount_type in ('percent', 'fixed')),
  discount_value    numeric(14, 2) check (discount_value is null or discount_value >= 0),
  amount            numeric(14, 2) not null default 0
);
create index if not exists purchase_order_items_po_idx on public.purchase_order_items (purchase_order_id, position);

create table if not exists public.purchase_order_status_history (
  id                uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders (id) on delete cascade,
  from_status       text,
  to_status         text not null,
  changed_by        uuid default auth.uid() references public.profiles (id) on delete set null,
  changed_at        timestamptz not null default now()
);
create index if not exists purchase_order_history_idx on public.purchase_order_status_history (purchase_order_id, changed_at desc);

-- updated_at, a number that never changes, and a status history row (plus an activity line) on every status change.
create or replace function public.purchase_orders_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.po_number is distinct from old.po_number then raise exception 'NUMBER_IMMUTABLE' using errcode = '42501'; end if;
    new.updated_at = now();
  end if;
  return new;
end $$;
drop trigger if exists purchase_orders_guard on public.purchase_orders;
create trigger purchase_orders_guard before insert or update on public.purchase_orders for each row execute function public.purchase_orders_guard();

create or replace function public.purchase_orders_history() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.purchase_order_status_history (purchase_order_id, from_status, to_status)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status);
    if tg_op = 'UPDATE' then
      perform public.log_document_activity('purchase_order', new.id, 'status', 'Status changed: ' || old.status || ' → ' || new.status);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists purchase_orders_history on public.purchase_orders;
create trigger purchase_orders_history after insert or update of status on public.purchase_orders for each row execute function public.purchase_orders_history();

-- Saves a PO and all its lines in one transaction. p.id empty = create. Totals are calculated by the app, never trusted from the browser.
create or replace function public.save_purchase_order(p jsonb) returns uuid language plpgsql as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_status text;
begin
  if not public.is_team_member() then raise exception 'NOT_AUTHORISED' using errcode = '42501'; end if;
  if v_id is null then
    insert into public.purchase_orders (reference_number, po_date) values (coalesce(p->>'reference_number', ''), coalesce(nullif(p->>'po_date', '')::date, current_date))
    returning id into v_id;
    perform public.log_document_activity('purchase_order', v_id, 'created', 'Purchase order created');
  else
    select status into v_status from public.purchase_orders where id = v_id for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_status in ('completed', 'cancelled') then raise exception 'NOT_EDITABLE'; end if;
    perform public.log_document_activity('purchase_order', v_id, 'edited', 'Purchase order saved');
  end if;

  update public.purchase_orders set
    reference_number = coalesce(p->>'reference_number', ''), po_date = coalesce(nullif(p->>'po_date', '')::date, po_date),
    delivery_date = nullif(p->>'delivery_date', '')::date, valid_until = nullif(p->>'valid_until', '')::date,
    project_name = coalesce(p->>'project_name', ''), project_id = nullif(p->>'project_id', '')::uuid, lead_id = nullif(p->>'lead_id', '')::uuid,
    company_id = nullif(p->>'company_id', '')::uuid, contact_id = nullif(p->>'contact_id', '')::uuid, vendor_id = nullif(p->>'vendor_id', '')::uuid,
    vendor_name = coalesce(p->>'vendor_name', ''), vendor_contact = coalesce(p->>'vendor_contact', ''), vendor_address = coalesce(p->>'vendor_address', ''),
    vendor_email = coalesce(p->>'vendor_email', ''), vendor_phone = coalesce(p->>'vendor_phone', ''), vendor_gstin = coalesce(p->>'vendor_gstin', ''),
    client_name = coalesce(p->>'client_name', ''), client_company = coalesce(p->>'client_company', ''), client_address = coalesce(p->>'client_address', ''),
    client_email = coalesce(p->>'client_email', ''), client_phone = coalesce(p->>'client_phone', ''), client_gstin = coalesce(p->>'client_gstin', ''),
    config = coalesce(p->'config', '{}'::jsonb),
    subtotal = coalesce((p->>'subtotal')::numeric, 0), discount_total = coalesce((p->>'discount_total')::numeric, 0), taxable_value = coalesce((p->>'taxable_value')::numeric, 0),
    cgst = coalesce((p->>'cgst')::numeric, 0), sgst = coalesce((p->>'sgst')::numeric, 0), igst = coalesce((p->>'igst')::numeric, 0),
    other_charges = coalesce((p->>'other_charges')::numeric, 0), round_off = coalesce((p->>'round_off')::numeric, 0), grand_total = coalesce((p->>'grand_total')::numeric, 0),
    payment_terms = coalesce(p->>'payment_terms', ''), delivery_terms = coalesce(p->>'delivery_terms', ''), scope_of_work = coalesce(p->>'scope_of_work', ''),
    additional_requirements = coalesce(p->>'additional_requirements', ''), cancellation_terms = coalesce(p->>'cancellation_terms', ''), notes = coalesce(p->>'notes', '')
  where id = v_id;

  delete from public.purchase_order_items where purchase_order_id = v_id;
  insert into public.purchase_order_items (purchase_order_id, position, description, notes, unit, qty, rate, discount_type, discount_value, amount)
  select v_id, (i.ord - 1)::int, i.x->>'description', nullif(i.x->>'notes', ''), coalesce(i.x->>'unit', ''), (i.x->>'qty')::numeric, (i.x->>'rate')::numeric,
         nullif(i.x->>'discount_type', ''), nullif(i.x->>'discount_value', '')::numeric, coalesce((i.x->>'amount')::numeric, 0)
  from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) with ordinality as i(x, ord);
  return v_id;
end $$;
grant execute on function public.save_purchase_order(jsonb) to authenticated;
grant usage on sequence public.purchase_order_seq to authenticated;

-- Row-level security: the whole team works with POs; only drafts can be deleted.
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.purchase_order_status_history enable row level security;
grant select, insert, update, delete on public.purchase_orders, public.purchase_order_items to authenticated;
grant select, insert on public.purchase_order_status_history to authenticated;

drop policy if exists purchase_orders_select on public.purchase_orders;
drop policy if exists purchase_orders_insert on public.purchase_orders;
drop policy if exists purchase_orders_update on public.purchase_orders;
drop policy if exists purchase_orders_delete on public.purchase_orders;
create policy purchase_orders_select on public.purchase_orders for select to authenticated using ((select public.is_team_member()));
create policy purchase_orders_insert on public.purchase_orders for insert to authenticated with check ((select public.is_team_member()));
create policy purchase_orders_update on public.purchase_orders for update to authenticated using ((select public.is_team_member())) with check ((select public.is_team_member()));
create policy purchase_orders_delete on public.purchase_orders for delete to authenticated using ((select public.is_team_member()) and status = 'draft');

drop policy if exists purchase_order_items_all on public.purchase_order_items;
create policy purchase_order_items_all on public.purchase_order_items for all to authenticated
  using ((select public.is_team_member())) with check ((select public.is_team_member()));

drop policy if exists purchase_order_history_select on public.purchase_order_status_history;
drop policy if exists purchase_order_history_insert on public.purchase_order_status_history;
create policy purchase_order_history_select on public.purchase_order_status_history for select to authenticated using ((select public.is_team_member()));
create policy purchase_order_history_insert on public.purchase_order_status_history for insert to authenticated with check ((select public.is_team_member()));
