-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- Lamplight RPCs. Every function here is SECURITY DEFINER with an empty
-- search_path, validates auth.uid() and its inputs, and is granted explicitly.
--
-- Lock order (prevents deadlocks):
--   1. per-user advisory lock (pg_advisory_xact_lock on the user id)
--   2. public.study_tables rows, always in ascending id order
--   3. public.group_members / public.study_groups rows of those tables
-- The background sweeper takes only step 2 (with SKIP LOCKED) and step 3.
--
-- "Effective active" membership: ended_at is null and
--   (status = 'arrived' or reserve_expires_at > now()).
-- Every capacity check uses that predicate, so a delayed sweeper never lets an
-- expired reservation hold a seat.

-- ---------------------------------------------------------------------------
-- Internal helpers (private schema; not callable through the API)
-- ---------------------------------------------------------------------------
create function private.require_uid() returns uuid
language plpgsql stable set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return v;
end $$;

create function private.lock_user(p_user uuid) returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('lamplight-user:' || p_user::text, 0));
$$;

create function private.logged_response(p_user uuid, p_request uuid) returns jsonb
language sql stable set search_path = '' as $$
  select response from private.request_log where user_id = p_user and request_id = p_request;
$$;

create function private.log_response(p_user uuid, p_request uuid, p_action text, p_response jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if p_request is not null then
    insert into private.request_log(user_id, request_id, action, response)
    values (p_user, p_request, p_action, p_response)
    on conflict do nothing;
  end if;
  return p_response;
end $$;

-- Expire reservations in one group whose deadline passed. Caller holds the table lock.
create function private.expire_group_reservations(p_group uuid) returns integer
language plpgsql set search_path = '' as $$
declare n integer;
begin
  update public.group_members
     set status = 'expired', ended_at = reserve_expires_at, end_reason = 'expired'
   where group_id = p_group and status = 'reserved' and ended_at is null
     and reserve_expires_at <= now();
  get diagnostics n = row_count;
  return n;
end $$;

create function private.effective_count(p_group uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::int from public.group_members
   where group_id = p_group and ended_at is null
     and (status = 'arrived' or reserve_expires_at > now());
$$;

-- End the group when no effective member remains. Caller holds the table lock.
create function private.end_group_if_empty(p_group uuid) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform private.expire_group_reservations(p_group);
  if private.effective_count(p_group) > 0 then
    return false;
  end if;
  update public.study_groups set ended_at = now() where id = p_group and ended_at is null;
  return true;
end $$;

-- Close one membership; writes the private study record when the member had arrived.
create function private.close_membership(
  p_member public.group_members, p_reason text, p_end timestamptz, p_requested timestamptz
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_record uuid;
  v_table public.study_tables;
  v_library public.libraries;
  v_end timestamptz;
begin
  if p_member.status = 'arrived' then
    select * into v_table from public.study_tables where id = p_member.table_id;
    select * into v_library from public.libraries where id = v_table.library_id;
    v_end := least(now(), greatest(p_member.arrived_at, coalesce(p_end, now())));
    insert into public.study_records(user_id, membership_id, library_id, library_name, table_id, floor, area,
      started_at, ended_at, duration_seconds, end_reason, end_requested_at, synced_at)
    values (p_member.user_id, p_member.id, v_library.id, v_library.name, v_table.id, v_table.floor, v_table.area,
      p_member.arrived_at, v_end, floor(extract(epoch from (v_end - p_member.arrived_at)))::int,
      case when p_reason = 'swapped' then 'swapped' else 'finished' end, p_requested, now())
    on conflict (membership_id) do nothing
    returning id into v_record;
  end if;
  update public.group_members
     set status = 'left', ended_at = now(),
         end_reason = case when p_member.status = 'arrived' then p_reason
                           when p_reason = 'swapped' then 'swapped' else 'left' end
   where id = p_member.id and ended_at is null;
  return v_record;
end $$;

create function private.membership_json(p_member public.group_members) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p_member.id,
    'group_id', p_member.group_id,
    'table_id', p_member.table_id,
    'status', case when p_member.status = 'reserved' and p_member.reserve_expires_at <= now()
                   then 'expired' else p_member.status end,
    'reserved_at', p_member.reserved_at,
    'reserve_expires_at', p_member.reserve_expires_at,
    'arrived_at', p_member.arrived_at,
    'ended_at', p_member.ended_at,
    'end_reason', p_member.end_reason,
    'preference_version_id', p_member.preference_version_id,
    'snapshot', jsonb_build_object(
      'nickname', p_member.nickname, 'school_group_id', p_member.school_group_id,
      'major', p_member.major, 'course', p_member.course, 'lamp_color', p_member.lamp_color,
      'study_mode_level', p_member.study_mode_level, 'partner_preference', p_member.partner_preference,
      'open_to_connect', p_member.open_to_connect));
$$;

-- Public, privacy-limited member list for one group (active members only).
create function private.public_members(p_group uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'member_id', m.id,
      'nickname', m.nickname,
      'school_group_id', m.school_group_id,
      'major', m.major,
      'course', m.course,
      'lamp_color', m.lamp_color,
      'study_mode_level', m.study_mode_level,
      'partner_preference', m.partner_preference,
      'open_to_connect', m.open_to_connect,
      'status', m.status,
      'is_me', m.user_id = p_viewer
    ) order by m.reserved_at, m.id), '[]'::jsonb)
  from public.group_members m
  where m.group_id = p_group and m.ended_at is null
    and (m.status = 'arrived' or m.reserve_expires_at > now());
$$;

-- ---------------------------------------------------------------------------
-- Profile and preferences
-- ---------------------------------------------------------------------------
create function public.set_nickname(p_nickname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_name text := btrim(coalesce(p_nickname, ''));
begin
  if char_length(v_name) not between 1 and 24 or v_name ~ '[[:cntrl:]]' or v_name ~ '@' then
    return jsonb_build_object('ok', false, 'code', 'invalid_nickname');
  end if;
  insert into public.profiles(user_id, nickname) values (v_uid, v_name)
  on conflict (user_id) do update set nickname = excluded.nickname, updated_at = now();
  return jsonb_build_object('ok', true, 'nickname', v_name);
end $$;

create function public.set_reminders(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_uid();
begin
  update public.profiles set reminders_enabled = coalesce(p_enabled, false), updated_at = now()
   where user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'profile_required');
  end if;
  return jsonb_build_object('ok', true, 'reminders_enabled', coalesce(p_enabled, false));
end $$;

create function private.preference_json(p public.preference_versions) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'created_at', p.created_at, 'study_mode_level', p.study_mode_level,
    'school_group_id', p.school_group_id, 'major', p.major, 'course', p.course,
    'lamp_color', p.lamp_color, 'partner_preference', p.partner_preference,
    'open_to_connect', p.open_to_connect, 'adopted_from', p.adopted_from);
$$;

create function public.save_preferences(
  p_request_id uuid,
  p_study_mode_level integer,
  p_school_group_id text,
  p_major text,
  p_course text,
  p_lamp_color text,
  p_partner_preference text,
  p_open_to_connect boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_prev jsonb;
  v_latest public.preference_versions;
  v_row public.preference_versions;
  v_major text := btrim(coalesce(p_major, ''));
  v_course text := btrim(coalesce(p_course, ''));
  v_school text := coalesce(p_school_group_id, '');
begin
  if p_request_id is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  v_prev := private.logged_response(v_uid, p_request_id);
  if v_prev is not null then return v_prev; end if;
  perform private.lock_user(v_uid);

  if not exists (select 1 from public.profiles where user_id = v_uid) then
    return jsonb_build_object('ok', false, 'code', 'profile_required');
  end if;
  if p_study_mode_level is null or p_study_mode_level not between 1 and 5
     or p_partner_preference is null or p_partner_preference not in ('solo', 'one', 'multiple')
     or p_open_to_connect is null
     or char_length(v_major) > 80 or char_length(v_course) > 30
     or v_school not in ('', 'arts-sciences', 'engineering', 'health-medicine', 'business',
       'education-social-policy', 'law', 'design-architecture', 'communication-media')
     or p_lamp_color is null or p_lamp_color !~ '^(#[0-9A-Fa-f]{6}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_preferences');
  end if;

  -- Confirming an unchanged form does not create a duplicate history entry.
  select v.* into v_latest from public.profiles p
    join public.preference_versions v on v.id = p.latest_preference_id
   where p.user_id = v_uid;
  if found and v_latest.study_mode_level = p_study_mode_level and v_latest.school_group_id = v_school
     and v_latest.major = v_major and v_latest.course = v_course and v_latest.lamp_color = p_lamp_color
     and v_latest.partner_preference = p_partner_preference and v_latest.open_to_connect = p_open_to_connect then
    return private.log_response(v_uid, p_request_id, 'save_preferences',
      jsonb_build_object('ok', true, 'created', false, 'preference', private.preference_json(v_latest)));
  end if;

  insert into public.preference_versions(user_id, study_mode_level, school_group_id, major, course,
    lamp_color, partner_preference, open_to_connect, client_request_id)
  values (v_uid, p_study_mode_level, v_school, v_major, v_course, p_lamp_color, p_partner_preference,
    p_open_to_connect, p_request_id)
  returning * into v_row;
  update public.profiles set latest_preference_id = v_row.id, updated_at = now() where user_id = v_uid;
  return private.log_response(v_uid, p_request_id, 'save_preferences',
    jsonb_build_object('ok', true, 'created', true, 'preference', private.preference_json(v_row)));
end $$;

create function public.adopt_preference_version(p_request_id uuid, p_version_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_prev jsonb;
  v_old public.preference_versions;
  v_row public.preference_versions;
begin
  if p_request_id is null or p_version_id is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  v_prev := private.logged_response(v_uid, p_request_id);
  if v_prev is not null then return v_prev; end if;
  perform private.lock_user(v_uid);
  select * into v_old from public.preference_versions where id = p_version_id and user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  insert into public.preference_versions(user_id, study_mode_level, school_group_id, major, course,
    lamp_color, partner_preference, open_to_connect, adopted_from, client_request_id)
  values (v_uid, v_old.study_mode_level, v_old.school_group_id, v_old.major, v_old.course, v_old.lamp_color,
    v_old.partner_preference, v_old.open_to_connect, v_old.id, p_request_id)
  returning * into v_row;
  update public.profiles set latest_preference_id = v_row.id, updated_at = now() where user_id = v_uid;
  return private.log_response(v_uid, p_request_id, 'adopt_preference_version',
    jsonb_build_object('ok', true, 'created', true, 'preference', private.preference_json(v_row)));
end $$;

-- ---------------------------------------------------------------------------
-- Seats
-- ---------------------------------------------------------------------------
-- Join an open table or start a group at an empty one. With p_allow_swap the
-- caller's current membership is ended (and recorded) in the same transaction;
-- any failure leaves the old seat and timer untouched.
create function public.claim_seat(p_request_id uuid, p_table_id text, p_allow_swap boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_prev jsonb;
  v_table public.study_tables;
  v_profile public.profiles;
  v_pref public.preference_versions;
  v_own public.group_members;
  v_group public.study_groups;
  v_new public.group_members;
  v_count integer;
  v_record uuid;
  v_created boolean := false;
begin
  if p_request_id is null or p_table_id is null or char_length(p_table_id) > 60 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  v_prev := private.logged_response(v_uid, p_request_id);
  if v_prev is not null then return v_prev; end if;
  perform private.lock_user(v_uid);
  -- A concurrent retry with the same id may have finished while we waited.
  v_prev := private.logged_response(v_uid, p_request_id);
  if v_prev is not null then return v_prev; end if;

  select t.* into v_table from public.study_tables t
    join public.libraries l on l.id = t.library_id
   where t.id = p_table_id and t.is_active and l.is_open;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'table_not_found');
  end if;

  select * into v_profile from public.profiles where user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'profile_required');
  end if;
  select * into v_pref from public.preference_versions where id = v_profile.latest_preference_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'preferences_required');
  end if;

  -- Lock every table this operation touches, in id order.
  select * into v_own from public.group_members where user_id = v_uid and ended_at is null;
  perform 1 from public.study_tables
   where id in (p_table_id, coalesce(v_own.table_id, p_table_id))
   order by id for update;

  -- Re-read the caller's membership under lock.
  select * into v_own from public.group_members where user_id = v_uid and ended_at is null for update;
  if found and v_own.status = 'reserved' and v_own.reserve_expires_at <= now() then
    perform private.end_group_if_empty(v_own.group_id);
    v_own := null;
  end if;

  if v_own.id is not null then
    if v_own.table_id = p_table_id then
      -- Retry or second tap on the same table: return the existing seat, deadline unchanged.
      return jsonb_build_object('ok', true, 'code', 'already_here',
        'membership', private.membership_json(v_own), 'server_now', now());
    end if;
    if not coalesce(p_allow_swap, false) then
      return jsonb_build_object('ok', false, 'code', 'already_has_seat',
        'membership', private.membership_json(v_own));
    end if;
  end if;

  -- Validate the target before touching the old seat.
  select * into v_group from public.study_groups where table_id = p_table_id and ended_at is null for update;
  if found then
    perform private.expire_group_reservations(v_group.id);
    v_count := private.effective_count(v_group.id);
    if v_count = 0 then
      update public.study_groups set ended_at = now() where id = v_group.id;
      v_group := null;
    elsif v_count >= v_table.capacity then
      return jsonb_build_object('ok', false, 'code', 'table_full', 'capacity', v_table.capacity, 'occupied', v_count);
    end if;
  end if;

  if v_own.id is not null then
    v_record := private.close_membership(v_own, 'swapped', now(), null);
    perform private.end_group_if_empty(v_own.group_id);
  end if;

  if v_group.id is null then
    insert into public.study_groups(table_id, created_by) values (p_table_id, v_uid) returning * into v_group;
    v_created := true;
  end if;

  insert into public.group_members(group_id, user_id, table_id, status, reserve_expires_at, preference_version_id,
    nickname, school_group_id, major, course, lamp_color, study_mode_level, partner_preference, open_to_connect)
  values (v_group.id, v_uid, p_table_id, 'reserved', now() + interval '3 minutes', v_pref.id,
    v_profile.nickname, v_pref.school_group_id, v_pref.major, v_pref.course, v_pref.lamp_color,
    v_pref.study_mode_level, v_pref.partner_preference, v_pref.open_to_connect)
  returning * into v_new;

  return private.log_response(v_uid, p_request_id, 'claim_seat', jsonb_build_object(
    'ok', true, 'code', case when v_created then 'created' else 'joined' end,
    'membership', private.membership_json(v_new),
    'swapped_record_id', v_record,
    'server_now', now()));
end $$;

create function public.confirm_arrival(p_request_id uuid, p_membership_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_prev jsonb;
  v_member public.group_members;
  v_decided_at timestamptz;
begin
  if p_request_id is null or p_membership_id is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  v_prev := private.logged_response(v_uid, p_request_id);
  if v_prev is not null then return v_prev; end if;
  perform private.lock_user(v_uid);

  select * into v_member from public.group_members where id = p_membership_id and user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  perform 1 from public.study_tables where id = v_member.table_id for update;
  select * into v_member from public.group_members where id = p_membership_id for update;

  if v_member.status = 'arrived' then
    return jsonb_build_object('ok', true, 'code', 'already_arrived',
      'membership', private.membership_json(v_member), 'server_now', now());
  end if;
  if v_member.ended_at is not null then
    return jsonb_build_object('ok', false,
      'code', case when v_member.end_reason = 'expired' then 'reservation_expired' else 'membership_ended' end);
  end if;

  -- Decide arrival vs. expiry with the server clock while holding the locks.
  v_decided_at := clock_timestamp();
  if v_member.reserve_expires_at <= v_decided_at then
    update public.group_members
       set status = 'expired', ended_at = reserve_expires_at, end_reason = 'expired'
     where id = v_member.id;
    perform private.end_group_if_empty(v_member.group_id);
    return jsonb_build_object('ok', false, 'code', 'reservation_expired');
  end if;

  update public.group_members set status = 'arrived', arrived_at = v_decided_at
   where id = v_member.id returning * into v_member;
  return private.log_response(v_uid, p_request_id, 'confirm_arrival', jsonb_build_object(
    'ok', true, 'code', 'arrived', 'membership', private.membership_json(v_member), 'server_now', now()));
end $$;

-- End (arrived) or cancel (reserved) one specific membership. Idempotent: the
-- membership id pins the request to one session, so an old/offline request can
-- never end a newer session.
create function public.end_study(p_request_id uuid, p_membership_id uuid, p_ended_at timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_prev jsonb;
  v_member public.group_members;
  v_record public.study_records;
  v_record_id uuid;
begin
  if p_request_id is null or p_membership_id is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  v_prev := private.logged_response(v_uid, p_request_id);
  if v_prev is not null then return v_prev; end if;
  perform private.lock_user(v_uid);

  select * into v_member from public.group_members where id = p_membership_id and user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  perform 1 from public.study_tables where id = v_member.table_id for update;
  select * into v_member from public.group_members where id = p_membership_id for update;

  if v_member.ended_at is not null then
    select * into v_record from public.study_records where membership_id = v_member.id;
    return jsonb_build_object('ok', true, 'code', 'already_ended',
      'end_reason', v_member.end_reason,
      'record', case when v_record.id is null then null else to_jsonb(v_record) - 'user_id' end);
  end if;

  if v_member.status = 'reserved' and v_member.reserve_expires_at <= now() then
    perform private.end_group_if_empty(v_member.group_id);
    return private.log_response(v_uid, p_request_id, 'end_study',
      jsonb_build_object('ok', true, 'code', 'already_ended', 'end_reason', 'expired', 'record', null));
  end if;

  v_record_id := private.close_membership(v_member, 'finished', p_ended_at, p_ended_at);
  perform private.end_group_if_empty(v_member.group_id);
  select * into v_record from public.study_records where id = v_record_id;
  return private.log_response(v_uid, p_request_id, 'end_study', jsonb_build_object(
    'ok', true, 'code', case when v_record_id is null then 'left' else 'ended' end,
    'record', case when v_record.id is null then null else to_jsonb(v_record) - 'user_id' end,
    'server_now', now()));
end $$;

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------
create function public.get_my_state() returns jsonb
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
      'nickname', v_profile.nickname, 'reminders_enabled', v_profile.reminders_enabled) end,
    'latest_preference', case when v_pref.id is null then null else private.preference_json(v_pref) end,
    'membership', v_membership);
end $$;

-- Map state for one library: physical tables with effective occupancy and the
-- public snapshot of active members only. Never returns emails, user ids,
-- preference history or study records.
create function public.get_library_state(p_library_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
begin
  if p_library_id is null or char_length(p_library_id) > 40 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'server_now', now(),
    'library', (select jsonb_build_object('id', l.id, 'name', l.name, 'is_open', l.is_open)
                  from public.libraries l where l.id = p_library_id),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', t.id, 'floor', t.floor, 'position_index', t.position_index, 'area', t.area,
          'x', t.x, 'y', t.y, 'capacity', t.capacity,
          'group_id', g.id,
          'members', case when g.id is null then '[]'::jsonb else private.public_members(g.id, v_uid) end
        ) order by t.floor, t.position_index)
      from public.study_tables t
      join public.libraries l on l.id = t.library_id and l.is_open
      left join public.study_groups g on g.table_id = t.id and g.ended_at is null
      where t.library_id = p_library_id and t.is_active), '[]'::jsonb));
end $$;

create function public.get_preference_history(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.preference_json(v) order by v.created_at desc), '[]'::jsonb)
  from (select * from public.preference_versions
         where user_id = private.require_uid()
         order by created_at desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200)) v;
$$;

create function public.get_study_records(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' order by r.ended_at desc), '[]'::jsonb)
  from (select * from public.study_records
         where user_id = private.require_uid()
         order by ended_at desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200)) r;
$$;

-- ---------------------------------------------------------------------------
-- Push subscriptions
-- ---------------------------------------------------------------------------
-- Re-registering an endpoint moves it to the current account, so a device that
-- switched accounts never keeps receiving the previous account's reminders.
create function public.upsert_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_uid();
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or coalesce(char_length(p_p256dh), 0) not between 1 and 200
     or coalesce(char_length(p_auth), 0) not between 1 and 100 then
    return jsonb_build_object('ok', false, 'code', 'invalid_subscription');
  end if;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, user_agent)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, last_seen_at = now();
  return jsonb_build_object('ok', true);
end $$;

create function public.remove_push_subscription(p_endpoint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_uid();
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------
-- Server-side maintenance (service_role / cron only)
-- ---------------------------------------------------------------------------
create function private.expire_stale_reservations() returns integer
language plpgsql set search_path = '' as $$
declare
  v_table text;
  v_group uuid;
  v_total integer := 0;
begin
  for v_table in
    select distinct t.id from public.study_tables t
     where exists (select 1 from public.group_members m
                    where m.table_id = t.id and m.status = 'reserved' and m.ended_at is null
                      and m.reserve_expires_at <= now())
        or exists (select 1 from public.study_groups g
                    where g.table_id = t.id and g.ended_at is null
                      and private.effective_count(g.id) = 0)
     order by t.id
  loop
    perform 1 from public.study_tables where id = v_table for update skip locked;
    if not found then continue; end if;  -- a user transaction holds it and sweeps itself
    for v_group in select id from public.study_groups where table_id = v_table and ended_at is null loop
      v_total := v_total + private.expire_group_reservations(v_group);
      perform private.end_group_if_empty(v_group);
    end loop;
  end loop;
  return v_total;
end $$;

-- Claims at most one reminder per active session: the *current* completed hour.
-- Missed earlier hours are skipped, so an outage never causes a burst.
-- A claimed delivery that has not finished is retried up to 3 attempts.
create function public.claim_due_reminders(p_limit integer default 200)
returns table (membership_id uuid, hour integer, user_id uuid, subscriptions jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r record;
  v_hour integer;
  v_claimed boolean;
begin
  for r in
    select m.id, m.user_id, m.arrived_at from public.group_members m
      join public.profiles p on p.user_id = m.user_id and p.reminders_enabled
     where m.status = 'arrived' and m.ended_at is null
       and m.arrived_at <= now() - interval '1 hour'
       and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
     order by m.arrived_at
     limit least(greatest(coalesce(p_limit, 200), 1), 1000)
  loop
    v_hour := floor(extract(epoch from (now() - r.arrived_at)) / 3600)::int;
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

-- Final re-check right before sending (session may have ended since the claim).
create function public.reminder_still_due(p_membership_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m
                   join public.profiles p on p.user_id = m.user_id and p.reminders_enabled
                  where m.id = p_membership_id and m.status = 'arrived' and m.ended_at is null);
$$;

create function public.record_reminder_result(
  p_membership_id uuid, p_hour integer, p_sent integer, p_retry boolean, p_gone_endpoints text[]
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.reminder_deliveries
     set sent_count = sent_count + greatest(coalesce(p_sent, 0), 0),
         finished_at = case when coalesce(p_retry, false) then null else now() end
   where membership_id = p_membership_id and hour = p_hour;
  if p_gone_endpoints is not null and cardinality(p_gone_endpoints) > 0 then
    delete from public.push_subscriptions where endpoint = any(p_gone_endpoints);
  end if;
end $$;

create function public.run_maintenance() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return jsonb_build_object('expired', private.expire_stale_reservations());
end $$;

-- ---------------------------------------------------------------------------
-- Execute privileges
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

grant execute on function
  public.set_nickname(text),
  public.set_reminders(boolean),
  public.save_preferences(uuid, integer, text, text, text, text, text, boolean),
  public.adopt_preference_version(uuid, uuid),
  public.claim_seat(uuid, text, boolean),
  public.confirm_arrival(uuid, uuid),
  public.end_study(uuid, uuid, timestamptz),
  public.get_my_state(),
  public.get_library_state(text),
  public.get_preference_history(integer),
  public.get_study_records(integer),
  public.upsert_push_subscription(text, text, text, text),
  public.remove_push_subscription(text)
to authenticated;

grant execute on function
  public.claim_due_reminders(integer),
  public.reminder_still_due(uuid),
  public.record_reminder_result(uuid, integer, integer, boolean, text[]),
  public.run_maintenance()
to service_role;

-- Future functions must opt in explicitly.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
