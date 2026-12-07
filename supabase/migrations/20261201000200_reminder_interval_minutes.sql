-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- 2026-12-01 user decision: each person chooses how many minutes between study
-- reminders (default 60). Replaces the global test-only interval setting from
-- 20261130000600 (private.settings is left in place but no longer read).
-- reminder_deliveries.hour now stores the reminder index (elapsed / interval).

alter table public.profiles
  add column reminder_interval_minutes integer not null default 60
  constraint profiles_reminder_interval_range check (reminder_interval_minutes between 1 and 240);

create function public.set_reminder_interval(p_minutes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_uid();
begin
  if p_minutes is null or p_minutes not between 1 and 240 then
    return jsonb_build_object('ok', false, 'code', 'invalid_interval');
  end if;
  update public.profiles set reminder_interval_minutes = p_minutes, updated_at = now()
   where user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'profile_required');
  end if;
  return jsonb_build_object('ok', true, 'reminder_interval_minutes', p_minutes);
end $$;

create or replace function public.get_my_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_profile public.profiles;
  v_pref public.preference_versions;
  v_member public.group_members;
  v_table public.study_tables;
  v_membership jsonb := null;
begin
  select * into v_profile from public.profiles where user_id = v_uid;
  if v_profile.latest_preference_id is not null then
    select * into v_pref from public.preference_versions where id = v_profile.latest_preference_id;
  end if;
  select * into v_member from public.group_members
   where user_id = v_uid and ended_at is null
     and (status = 'arrived' or reserve_expires_at > now());
  if found then
    select * into v_table from public.study_tables where id = v_member.table_id;
    v_membership := private.membership_json(v_member) || jsonb_build_object(
      'table', jsonb_build_object('id', v_table.id, 'library_id', v_table.library_id, 'floor', v_table.floor,
        'area', v_table.area, 'x', v_table.x, 'y', v_table.y, 'capacity', v_table.capacity),
      'members', private.public_members(v_member.group_id, v_uid));
  end if;
  return jsonb_build_object(
    'server_now', now(),
    'user_id', v_uid,
    'profile', case when v_profile.user_id is null then null else jsonb_build_object(
      'nickname', v_profile.nickname, 'reminders_enabled', v_profile.reminders_enabled,
      'reminder_interval_minutes', v_profile.reminder_interval_minutes) end,
    'latest_preference', case when v_pref.id is null then null else private.preference_json(v_pref) end,
    'membership', v_membership);
end $$;

create or replace function private.reminders_due() returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
      join public.profiles p on p.user_id = m.user_id and p.reminders_enabled
     where m.status = 'arrived' and m.ended_at is null
       and m.arrived_at <= now() - make_interval(mins => p.reminder_interval_minutes)
       and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
       and not exists (
         select 1 from public.reminder_deliveries d
          where d.membership_id = m.id
            and d.hour = floor(extract(epoch from (now() - m.arrived_at)) / (p.reminder_interval_minutes * 60))::int
            and (d.finished_at is not null or d.attempts >= 3 or d.claimed_at >= now() - interval '2 minutes')));
$$;

-- New name (instead of changing claim_due_reminders' return type) so this migration
-- only adds/replaces objects. The old claim_due_reminders is no longer called.
-- Claims at most one reminder per active session: the *current* completed interval.
-- Missed earlier intervals are skipped, so an outage never causes a burst.
-- A claimed delivery that has not finished is retried up to 3 attempts.
create function public.claim_due_study_reminders(p_limit integer default 200)
returns table (membership_id uuid, hour integer, interval_minutes integer, user_id uuid, subscriptions jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r record;
  v_hour integer;
  v_claimed boolean;
begin
  for r in
    select m.id, m.user_id, m.arrived_at, p.reminder_interval_minutes as mins from public.group_members m
      join public.profiles p on p.user_id = m.user_id and p.reminders_enabled
     where m.status = 'arrived' and m.ended_at is null
       and m.arrived_at <= now() - make_interval(mins => p.reminder_interval_minutes)
       and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
     order by m.arrived_at
     limit least(greatest(coalesce(p_limit, 200), 1), 1000)
  loop
    v_hour := floor(extract(epoch from (now() - r.arrived_at)) / (r.mins * 60))::int;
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
      interval_minutes := r.mins;
      user_id := r.user_id;
      subscriptions := (select coalesce(jsonb_agg(jsonb_build_object(
          'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
        from public.push_subscriptions s where s.user_id = r.user_id);
      return next;
    end if;
  end loop;
end $$;

revoke execute on function public.set_reminder_interval(integer), public.claim_due_study_reminders(integer) from public, anon, authenticated;
grant execute on function public.set_reminder_interval(integer) to authenticated;
grant execute on function public.claim_due_study_reminders(integer) to service_role;
