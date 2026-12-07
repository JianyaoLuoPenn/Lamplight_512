-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- Reminder interval as a server-side setting (default 3600 s = hourly).
-- For device testing an admin can shorten it, e.g.:
--   update private.settings set value = '30' where key = 'reminder_interval_seconds';
-- and restore it afterwards:
--   update private.settings set value = '3600' where key = 'reminder_interval_seconds';
-- Reminders are dispatched by a once-a-minute cron job, so intervals under 60 s
-- still fire at most about once a minute per session (skipped units are not sent).

create table private.settings (
  key text primary key,
  value text not null
);
revoke all on private.settings from public, anon, authenticated;
insert into private.settings(key, value) values ('reminder_interval_seconds', '3600');

create function private.reminder_interval_seconds() returns integer
language sql stable set search_path = '' as $$
  select greatest(coalesce((select value::integer from private.settings
                             where key = 'reminder_interval_seconds'), 3600), 10);
$$;

create or replace function private.reminders_due() returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
      join public.profiles p on p.user_id = m.user_id and p.reminders_enabled
     where m.status = 'arrived' and m.ended_at is null
       and m.arrived_at <= now() - make_interval(secs => private.reminder_interval_seconds())
       and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
       and not exists (
         select 1 from public.reminder_deliveries d
          where d.membership_id = m.id
            and d.hour = floor(extract(epoch from (now() - m.arrived_at)) / private.reminder_interval_seconds())::int
            and (d.finished_at is not null or d.attempts >= 3 or d.claimed_at >= now() - interval '2 minutes')));
$$;

-- Claims at most one reminder per active session: the *current* completed interval.
-- Missed earlier intervals are skipped, so an outage never causes a burst.
-- A claimed delivery that has not finished is retried up to 3 attempts.
create or replace function public.claim_due_reminders(p_limit integer default 200)
returns table (membership_id uuid, hour integer, user_id uuid, subscriptions jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r record;
  v_hour integer;
  v_claimed boolean;
  v_secs integer := private.reminder_interval_seconds();
begin
  for r in
    select m.id, m.user_id, m.arrived_at from public.group_members m
      join public.profiles p on p.user_id = m.user_id and p.reminders_enabled
     where m.status = 'arrived' and m.ended_at is null
       and m.arrived_at <= now() - make_interval(secs => v_secs)
       and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
     order by m.arrived_at
     limit least(greatest(coalesce(p_limit, 200), 1), 1000)
  loop
    v_hour := floor(extract(epoch from (now() - r.arrived_at)) / v_secs)::int;
    v_claimed := false;
    insert into public.reminder_deliveries(membership_id, hour, user_id)
    values (r.id, v_hour, r.user_id)
    on conflict on constraint reminder_deliveries_pkey do nothing;
    if found then
      v_claimed := true;
    else
      update public.reminder_deliveries d
         set attempts = d.attempts + 1, claimed_at = now()
       where d.membership_id = r.id and d.hour = v_hour and d.finished_at is null
         and d.attempts < 3 and d.claimed_at < now() - interval '2 minutes';
      v_claimed := found;
    end if;
    if v_claimed then
      membership_id := r.id;
      hour := v_hour;
      user_id := r.user_id;
      subscriptions := (select coalesce(jsonb_agg(jsonb_build_object(
          'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
        from public.push_subscriptions s where s.user_id = r.user_id);
      return next;
    end if;
  end loop;
end $$;
