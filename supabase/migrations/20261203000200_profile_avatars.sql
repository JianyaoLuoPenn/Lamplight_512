-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- 2026-12-03 user decision: people can upload their own profile picture. The
-- nickname initial on their lamp colour stays the default. The app crops the
-- photo to a square on the device, then uploads a small JPEG.
--
-- Storage: public-read bucket "avatars". File names are random (32 hex
-- characters + .jpg) and carry no user id. Only the owner can upload, list or
-- delete their own files. A profile points at its current photo with
-- profiles.avatar_path, which set_avatar only accepts for a file the caller owns.
-- Others see the photo wherever they already see the nickname: table members,
-- study-log companions and companion cards.

alter table public.profiles
  add column avatar_path text
  constraint profiles_avatar_path check (avatar_path ~ '^[0-9a-f]{32}\.jpg$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 262144, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Uploaded files that are not the current photo (normally 0: the app removes the
-- old photo after switching). Caps abuse at a few stray files per account.
create function private.stray_avatar_count(p_uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from storage.objects o
   where o.bucket_id = 'avatars' and o.owner_id = p_uid::text
     and o.name is distinct from (select avatar_path from public.profiles where user_id = p_uid);
$$;
revoke execute on function private.stray_avatar_count(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.stray_avatar_count(uuid) to authenticated;

create policy "avatars: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name ~ '^[0-9a-f]{32}\.jpg$'
              and private.stray_avatar_count((select auth.uid())) < 3);
create policy "avatars: see own files" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and owner_id = (select auth.uid())::text);
create policy "avatars: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and owner_id = (select auth.uid())::text);

-- Point the profile at an uploaded photo, or null to go back to the initial.
-- Returns the previous path so the app can delete that file.
create function public.set_avatar(p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_previous text;
begin
  select avatar_path into v_previous from public.profiles where user_id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'profile_required');
  end if;
  if p_path is not null and not exists (
    select 1 from storage.objects
     where bucket_id = 'avatars' and name = p_path and owner_id = v_uid::text) then
    return jsonb_build_object('ok', false, 'code', 'avatar_not_found');
  end if;
  update public.profiles set avatar_path = p_path, updated_at = now() where user_id = v_uid;
  return jsonb_build_object('ok', true, 'avatar_path', p_path,
    'previous', case when v_previous is distinct from p_path then v_previous end);
end $$;
revoke execute on function public.set_avatar(text) from public, anon, authenticated;
grant execute on function public.set_avatar(text) to authenticated;

-- get_my_state: profile now carries avatar_path.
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
      'reminder_interval_minutes', v_profile.reminder_interval_minutes,
      'avatar_path', v_profile.avatar_path) end,
    'latest_preference', case when v_pref.id is null then null else private.preference_json(v_pref) end,
    'membership', v_membership);
end $$;

-- Table members: the person's current photo (live, not a join-time snapshot).
create or replace function private.public_members(p_group uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'member_id', m.id,
      'nickname', m.nickname,
      'avatar_path', (select p.avatar_path from public.profiles p where p.user_id = m.user_id),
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

-- Study-log companions and cards: add the photo.
create or replace function private.record_companions(p_record_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', c.id, 'nickname', c.nickname, 'lamp_color', c.lamp_color,
           'avatar_path', (select p.avatar_path from public.profiles p where p.user_id = c.user_id))
           order by c.arrived_at), '[]'::jsonb)
  from (
    select distinct on (o.user_id) o.id, o.user_id, o.nickname, o.lamp_color, o.arrived_at
      from public.study_records r
      join public.group_members m on m.id = r.membership_id
      join public.group_members o on o.group_id = m.group_id and o.user_id <> r.user_id
     where r.id = p_record_id
       and o.arrived_at is not null
       and o.arrived_at <= r.ended_at
       and coalesce(o.ended_at, now()) >= r.started_at
     order by o.user_id, o.arrived_at
  ) c;
$$;

create or replace function public.get_companion_card(p_member_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_other public.group_members;
  v_card public.contact_cards;
begin
  select o.* into v_other
    from public.group_members o
   where o.id = p_member_id
     and o.user_id <> v_uid
     and o.arrived_at is not null
     and exists (
       select 1
         from public.study_records r
         join public.group_members m on m.id = r.membership_id
        where r.user_id = v_uid
          and m.group_id = o.group_id
          and o.arrived_at <= r.ended_at
          and coalesce(o.ended_at, now()) >= r.started_at);
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_other.open_to_connect then
    select * into v_card from public.contact_cards where user_id = v_other.user_id;
  end if;

  return jsonb_build_object('ok', true, 'card', jsonb_build_object(
    'nickname', v_other.nickname,
    'avatar_path', (select p.avatar_path from public.profiles p where p.user_id = v_other.user_id),
    'lamp_color', v_other.lamp_color,
    'school_group_id', v_other.school_group_id,
    'major', v_other.major,
    'open_to_connect', v_other.open_to_connect,
    'phone', case when v_other.open_to_connect then coalesce(v_card.phone, '') else '' end,
    'email', case when v_other.open_to_connect then coalesce(v_card.email, '') else '' end));
end $$;
