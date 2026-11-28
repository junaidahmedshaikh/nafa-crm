-- NAFA Business OS — dashboard performance: every headline number in ONE round trip.
--
-- Additive and idempotent. No table, column or row is changed. The dashboard previously issued ~12 separate count queries
-- (one HTTP request each); this returns them together. SECURITY INVOKER: the caller's RLS applies exactly as before.
-- The app falls back to the old per-count queries if this function is not installed yet.

create or replace function public.dashboard_counts(p_month_start timestamptz, p_today_start timestamptz, p_today_end timestamptz)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'active_leads',      count(*) filter (where l.status in ('new','contacted','qualified','brief_received','proposal_in_progress','proposal_sent','negotiation')),
    'new_this_month',    count(*) filter (where l.created_at >= p_month_start),
    'qualified',         count(*) filter (where l.status in ('qualified','brief_received','proposal_in_progress','proposal_sent','negotiation')),
    'proposals_pending', count(*) filter (where l.status in ('proposal_in_progress','proposal_sent')),
    'won_this_month',    count(*) filter (where l.status = 'won' and l.closed_at >= p_month_start),
    'total_leads',       count(*),
    'quotations_awaiting',  (select count(*) from public.quotations q where q.status = 'sent'),
    'quotations_accepted',  (select count(*) from public.quotations q where q.status = 'accepted'),
    'invoices_outstanding', (select count(*) from public.invoices i where i.state = 'issued'),
    'invoices_overdue',     (select count(*) from public.invoice_list v where v.payment_status = 'overdue'),
    'followups_overdue',    (select count(*) from public.follow_up_list f where f.status = 'pending' and f.due_at <  p_today_start),
    'followups_today',      (select count(*) from public.follow_up_list f where f.status = 'pending' and f.due_at >= p_today_start and f.due_at < p_today_end)
  )
  from public.leads l
  where l.archived_at is null;
$$;
revoke all on function public.dashboard_counts(timestamptz, timestamptz, timestamptz) from public, anon;
grant execute on function public.dashboard_counts(timestamptz, timestamptz, timestamptz) to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.dashboard_counts(timestamptz, timestamptz, timestamptz) to service_role;
  end if;
end $$;
