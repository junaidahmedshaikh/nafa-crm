-- Per-PO signature and company stamp choice. Defaults: company signature printed, stamp printed. Safe to run twice.
alter table public.purchase_orders
  add column if not exists signature_mode     text not null default 'default' check (signature_mode in ('default', 'off', 'custom')),
  add column if not exists signature_data_uri text,
  add column if not exists show_stamp         boolean not null default true;
