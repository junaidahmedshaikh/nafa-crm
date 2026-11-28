-- Company signature (uploaded in Settings -> Documents) and optional per-document signature override.
-- Images are stored inline as PNG/JPEG data URIs (like proposal images): no storage bucket needed, protected by the same RLS as the rows.
-- Safe to run more than once.

alter table public.document_settings
  add column if not exists show_signature      boolean not null default true,
  add column if not exists signature_data_uri  text,
  add column if not exists signature_width_pt  integer not null default 100,
  add column if not exists signature_align     text    not null default 'right';

alter table public.document_settings drop constraint if exists document_settings_signature_chk;
alter table public.document_settings add constraint document_settings_signature_chk check (
  signature_width_pt between 50 and 200
  and signature_align in ('left', 'center', 'right')
  and (signature_data_uri is null or (signature_data_uri ~ '^data:image/(png|jpeg);base64,' and length(signature_data_uri) <= 600000))
);

-- Per document: 'default' = company signature, 'off' = print none, 'custom' = this document's own image.
-- Editable while the document is a draft; an issued document keeps the signature it was issued with (its snapshot).
alter table public.quotations
  add column if not exists signature_mode     text not null default 'default',
  add column if not exists signature_data_uri text;
alter table public.invoices
  add column if not exists signature_mode     text not null default 'default',
  add column if not exists signature_data_uri text;
alter table public.proposals
  add column if not exists signature_mode     text not null default 'default',
  add column if not exists signature_data_uri text;

do $$
declare t text;
begin
  foreach t in array array['quotations', 'invoices', 'proposals'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_signature_chk');
    execute format($f$alter table public.%I add constraint %I check (
      signature_mode in ('default', 'off', 'custom')
      and (signature_data_uri is null or (signature_data_uri ~ '^data:image/(png|jpeg);base64,' and length(signature_data_uri) <= 600000))
      and (signature_mode <> 'custom' or signature_data_uri is not null))$f$, t, t || '_signature_chk');
  end loop;
end $$;
