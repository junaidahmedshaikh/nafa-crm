-- 1. Only an administrator or management may approve a purchase order (enforced here, not only on screen).
-- 2. A purchase order can be added to the project's expenses once.

create or replace function public.purchase_orders_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
declare unapproved constant text[] := array['draft', 'pending_approval', 'cancelled'];
begin
  -- no signed-in user = the SQL editor or a server job
  if auth.uid() is null or coalesce(public.fin_role() in ('admin', 'management'), false) then return new; end if;

  if tg_op = 'INSERT' then
    if not new.status = any (unapproved) then raise exception 'NOT_APPROVER' using errcode = '42501'; end if;
  elsif new.status is distinct from old.status then
    if old.status = any (unapproved) and not new.status = any (unapproved) then raise exception 'NOT_APPROVER' using errcode = '42501'; end if;
  elsif not old.status = any (unapproved)
    and (new.grand_total, new.vendor_id, new.vendor_name, new.vendor_email) is distinct from (old.grand_total, old.vendor_id, old.vendor_name, old.vendor_email) then
    new.status := 'pending_approval';   -- what was approved has changed
  end if;
  return new;
end $$;
drop trigger if exists purchase_orders_approval on public.purchase_orders;
create trigger purchase_orders_approval before insert or update on public.purchase_orders for each row execute function public.purchase_orders_approval();

-- "update of status" would miss a status changed by the trigger above; the function itself only logs real changes.
drop trigger if exists purchase_orders_history on public.purchase_orders;
create trigger purchase_orders_history after insert or update on public.purchase_orders for each row execute function public.purchase_orders_history();

alter table public.expenses add column if not exists purchase_order_id uuid references public.purchase_orders (id) on delete set null;
create unique index if not exists expenses_purchase_order_uidx on public.expenses (purchase_order_id) where deleted_at is null;
