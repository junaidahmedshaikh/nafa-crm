-- Calls the email jobs every few minutes from Supabase (Vercel's daily cron is too slow for timed and bulk email).
-- Run once in the SQL editor after replacing <CRON_SECRET> (same value as on Vercel) and, if different, the site address.
-- Do not commit the file with the real secret in it. Safe to re-run: a job with the same name is replaced.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('nafa-scheduled-emails', '*/5 * * * *', $$
  select net.http_get(url := 'https://nafa-crm.vercel.app/api/cron/scheduled', headers := '{"Authorization": "Bearer <CRON_SECRET>"}'::jsonb, timeout_milliseconds := 60000); $$);
select cron.schedule('nafa-campaign-send', '*/5 * * * *', $$
  select net.http_get(url := 'https://nafa-crm.vercel.app/api/cron/email-send', headers := '{"Authorization": "Bearer <CRON_SECRET>"}'::jsonb, timeout_milliseconds := 60000); $$);
select cron.schedule('nafa-reply-check', '*/15 * * * *', $$
  select net.http_get(url := 'https://nafa-crm.vercel.app/api/cron/email-replies', headers := '{"Authorization": "Bearer <CRON_SECRET>"}'::jsonb, timeout_milliseconds := 60000); $$);

-- Check:  select jobname, schedule from cron.job;   select status_code, created from net._http_response order by created desc limit 10;
-- Remove: select cron.unschedule('nafa-scheduled-emails');  (likewise for the other two)
