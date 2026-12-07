-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- 2026-12-03 user decision: the study log names everyone you studied with
-- (whether or not they are open to connecting). Tapping a name shows their
-- avatar and, only if they chose "Connect later: Yes" for that session, the
-- contact details they keep in account settings. Otherwise it says they are
-- not open to connecting.
--
-- "Studied with" = arrived at the same table group, with overlapping
-- arrived-to-ended time. Contact details are never readable directly: only
-- through get_companion_card, which re-checks that relationship server-side.

create table public.contact_cards (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null default ''
    constraint contact_cards_phone check (phone = '' or phone ~ '^\+?[0-9][0-9 ().-]{4,28}$'),
  email text not null default ''
    constraint contact_cards_email check (email = '' or (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  updated_at timestamptz not null default now()
);
alter table public.contact_cards enable row level security;
revoke all on public.contact_cards from public, anon, authenticated;
-- No client policies: definer functions only.

-- Index for "who else was in this group".
create index if not exists group_members_by_group on public.group_members(group_id);

-- Other people who were seated (arrived) at the same table group while this record ran.
create function private.record_companions(p_record_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', c.id, 'nickname', c.nickname, 'lamp_color', c.lamp_color) order by c.arrived_at), '[]'::jsonb)
  from (
    select distinct on (o.user_id) o.id, o.nickname, o.lamp_color, o.arrived_at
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
revoke execute on function private.record_companions(uuid) from public, anon, authenticated;

create or replace function public.get_study_records(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg((to_jsonb(r) - 'user_id') || jsonb_build_object('companions', private.record_companions(r.id))
                            order by r.ended_at desc), '[]'::jsonb)
  from (select * from public.study_records
         where user_id = private.require_uid()
         order by ended_at desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200)) r;
$$;

-- One companion's card. Contact details only when that person chose
-- "Connect later: Yes" for the session you shared.
create function public.get_companion_card(p_member_id uuid) returns jsonb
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
    'lamp_color', v_other.lamp_color,
    'school_group_id', v_other.school_group_id,
    'major', v_other.major,
    'open_to_connect', v_other.open_to_connect,
    'phone', case when v_other.open_to_connect then coalesce(v_card.phone, '') else '' end,
    'email', case when v_other.open_to_connect then coalesce(v_card.email, '') else '' end));
end $$;

create function public.get_my_contact() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true,
    'phone', coalesce((select phone from public.contact_cards where user_id = private.require_uid()), ''),
    'email', coalesce((select email from public.contact_cards where user_id = private.require_uid()), ''));
$$;

-- Saving both fields empty removes the card.
create function public.set_my_contact(p_phone text, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_phone text := btrim(coalesce(p_phone, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_phone <> '' and v_phone !~ '^\+?[0-9][0-9 ().-]{4,28}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if v_email <> '' and (char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    return jsonb_build_object('ok', false, 'code', 'invalid_email');
  end if;
  if v_phone = '' and v_email = '' then
    delete from public.contact_cards where user_id = v_uid;
  else
    insert into public.contact_cards(user_id, phone, email) values (v_uid, v_phone, v_email)
    on conflict (user_id) do update set phone = excluded.phone, email = excluded.email, updated_at = now();
  end if;
  return jsonb_build_object('ok', true, 'phone', v_phone, 'email', v_email);
end $$;

revoke execute on function public.get_companion_card(uuid), public.get_my_contact(), public.set_my_contact(text, text)
  from public, anon, authenticated;
grant execute on function public.get_companion_card(uuid), public.get_my_contact(), public.set_my_contact(text, text)
  to authenticated;
