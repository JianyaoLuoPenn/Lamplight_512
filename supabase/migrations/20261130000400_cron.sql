-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- Server-side schedules (Supabase Cron = pg_cron, included in the Free plan).
--  * every minute: expire 3-minute reservations that were not confirmed
--  * every minute: if any hourly reminder is due, call the hourly-reminders Edge Function
--  * daily: prune the idempotency log
--
-- The Edge Function URL and shared secret are read from Supabase Vault, never
-- stored in this file. Create them once per project (SQL editor):
--   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1', 'lamplight_functions_url');
--   select vault.create_secret('<random string, same as CRON_SECRET function secret>', 'lamplight_cron_secret');
-- Until both exist, reminder dispatch is a no-op (reservations still expire).

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create function private.reminders_due() returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
      join public.profiles p on p.user_id = m.user_id and p.reminders_enabled
     where m.status = 'arrived' and m.ended_at is null
       and m.arrived_at <= now() - interval '1 hour'
       and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
       and not exists (
         select 1 from public.reminder_deliveries d
          where d.membership_id = m.id
            and d.hour = floor(extract(epoch from (now() - m.arrived_at)) / 3600)::int
            and (d.finished_at is not null or d.attempts >= 3 or d.claimed_at >= now() - interval '2 minutes')));
$$;

create function private.dispatch_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  if not private.reminders_due() then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'lamplight_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'lamplight_cron_secret';
  if v_url is null or v_secret is null then
    raise notice 'lamplight: vault secrets lamplight_functions_url / lamplight_cron_secret missing; reminders skipped';
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/hourly-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-lamplight-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 15000);
end $$;

revoke execute on function private.reminders_due(), private.dispatch_reminders() from public, anon, authenticated;

select cron.schedule('lamplight-expire-reservations', '* * * * *', 'select private.expire_stale_reservations()');
select cron.schedule('lamplight-hourly-reminders', '* * * * *', 'select private.dispatch_reminders()');
select cron.schedule('lamplight-prune-request-log', '17 3 * * *',
  $$delete from private.request_log where created_at < now() - interval '2 days'$$);
