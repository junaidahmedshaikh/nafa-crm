-- NAFA Business OS — Purchase Order numbering via document_sequences (editable in Settings → Documents).
-- Starts at 13 (NAFA-PO-YY-013) unless the sequence is already further ahead. Additive and safe to re-run.

insert into public.document_sequences (doc_type, prefix, padding, next_number)
values (
  'purchase_order',
  'NAFA-PO-' || to_char((now() at time zone 'Asia/Kolkata'), 'YY') || '-',
  3,
  greatest(13, (select last_value + case when is_called then 1 else 0 end from public.purchase_order_seq))
)
on conflict (doc_type) do update
  set next_number = greatest(public.document_sequences.next_number, excluded.next_number);

alter table public.purchase_orders alter column po_number set default '';

create or replace function public.purchase_orders_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.po_number is null or btrim(new.po_number) = '' then
      new.po_number := public.next_document_number('purchase_order');
    end if;
  elsif tg_op = 'UPDATE' then
    if new.po_number is distinct from old.po_number then
      raise exception 'NUMBER_IMMUTABLE' using errcode = '42501';
    end if;
    new.updated_at = now();
  end if;
  return new;
end $$;
