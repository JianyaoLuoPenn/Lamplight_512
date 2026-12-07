-- Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
-- review and testing. See ATTRIBUTIONS.md.
-- Lamplight core schema: accounts, preferences, fixed tables, groups, memberships,
-- study records, push subscriptions and reminder deliveries.
-- All client writes go through SECURITY DEFINER RPCs (see 20261130000200_rpc.sql).

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fixed places
-- ---------------------------------------------------------------------------
create table public.libraries (
  id text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  name text not null,
  is_open boolean not null default false,
  sort_order int not null default 0
);

create table public.floors (
  library_id text not null references public.libraries(id),
  floor smallint not null check (floor between 0 and 20),
  label text not null,
  primary key (library_id, floor)
);

create table public.study_tables (
  id text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  library_id text not null,
  floor smallint not null,
  position_index smallint not null check (position_index >= 0),
  area text not null,
  x numeric(6,2) not null check (x between 0 and 100),
  y numeric(6,2) not null check (y between 0 and 100),
  capacity smallint not null check (capacity between 1 and 12),
  is_active boolean not null default true,
  foreign key (library_id, floor) references public.floors(library_id, floor),
  unique (library_id, floor, position_index)
);

-- Realtime signal table: one row per physical table, bumped on every membership
-- change. Holds no personal data, so every signed-in user may read it.
create table public.table_activity (
  table_id text primary key references public.study_tables(id),
  library_id text not null,
  floor smallint not null,
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Accounts and preferences
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null
    check (char_length(nickname) between 1 and 24 and nickname = btrim(nickname) and nickname !~ '[[:cntrl:]]'),
  latest_preference_id uuid,
  reminders_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.preference_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  study_mode_level smallint not null check (study_mode_level between 1 and 5),
  school_group_id text not null check (school_group_id in (
    '', 'arts-sciences', 'engineering', 'health-medicine', 'business',
    'education-social-policy', 'law', 'design-architecture', 'communication-media')),
  major text not null default '' check (char_length(major) <= 80 and major !~ '[[:cntrl:]]'),
  course text not null default '' check (char_length(course) <= 30 and course !~ '[[:cntrl:]]'),
  lamp_color text not null check (lamp_color ~ '^(#[0-9A-Fa-f]{6}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$'),
  partner_preference text not null check (partner_preference in ('solo', 'one', 'multiple')),
  open_to_connect boolean not null,
  adopted_from uuid references public.preference_versions(id),
  client_request_id uuid,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, client_request_id)
);
create index preference_versions_user_created on public.preference_versions(user_id, created_at desc);

alter table public.profiles
  add constraint profiles_latest_preference_fk
  foreign key (latest_preference_id, user_id) references public.preference_versions(id, user_id);

-- Preference history is immutable.
create function private.reject_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'immutable_row' using errcode = 'P0001';
end $$;
create trigger preference_versions_immutable before update on public.preference_versions
  for each row execute function private.reject_update();

-- ---------------------------------------------------------------------------
-- Groups and memberships
-- ---------------------------------------------------------------------------
create table public.study_groups (
  id uuid primary key default gen_random_uuid(),
  table_id text not null references public.study_tables(id),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
-- At most one active group per physical table.
create unique index study_groups_one_active_per_table on public.study_groups(table_id) where ended_at is null;

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  table_id text not null references public.study_tables(id),
  status text not null check (status in ('reserved', 'arrived', 'left', 'expired')),
  reserved_at timestamptz not null default now(),
  reserve_expires_at timestamptz not null,
  arrived_at timestamptz,
  ended_at timestamptz,
  end_reason text check (end_reason in ('finished', 'left', 'swapped', 'expired')),
  preference_version_id uuid not null references public.preference_versions(id),
  -- Public snapshot fixed at join/create time.
  nickname text not null,
  school_group_id text not null,
  major text not null,
  course text not null,
  lamp_color text not null,
  study_mode_level smallint not null check (study_mode_level between 1 and 5),
  partner_preference text not null check (partner_preference in ('solo', 'one', 'multiple')),
  open_to_connect boolean not null,
  check ((status in ('reserved', 'arrived')) = (ended_at is null)),
  check (status <> 'arrived' or arrived_at is not null),
  check ((ended_at is null) = (end_reason is null))
);
-- One reserved-or-arrived membership per account (stale reservations are
-- expired under lock before a new one is inserted).
create unique index group_members_one_active_per_user on public.group_members(user_id) where ended_at is null;
create index group_members_active_by_group on public.group_members(group_id) where ended_at is null;
create index group_members_stale_reservations on public.group_members(reserve_expires_at) where status = 'reserved';
create index group_members_user on public.group_members(user_id, reserved_at desc);

-- ---------------------------------------------------------------------------
-- Private study records
-- ---------------------------------------------------------------------------
create table public.study_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  membership_id uuid not null unique,
  library_id text not null,
  library_name text not null,
  table_id text not null,
  floor smallint not null,
  area text not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_seconds integer not null check (duration_seconds >= 0),
  end_reason text not null check (end_reason in ('finished', 'swapped')),
  end_requested_at timestamptz,
  synced_at timestamptz not null default now(),
  check (ended_at >= started_at)
);
create index study_records_user on public.study_records(user_id, ended_at desc);

-- ---------------------------------------------------------------------------
-- Push subscriptions and reminder deliveries
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions(user_id);

create table public.reminder_deliveries (
  membership_id uuid not null references public.group_members(id) on delete cascade,
  hour integer not null check (hour >= 1),
  user_id uuid not null references auth.users(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  attempts integer not null default 1,
  sent_count integer not null default 0,
  finished_at timestamptz,
  primary key (membership_id, hour)
);

-- ---------------------------------------------------------------------------
-- Idempotency log (private schema, never exposed through the API)
-- ---------------------------------------------------------------------------
create table private.request_log (
  user_id uuid not null,
  request_id uuid not null,
  action text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);

-- ---------------------------------------------------------------------------
-- Realtime activity trigger
-- ---------------------------------------------------------------------------
create function private.bump_table_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.table_activity set version = version + 1, updated_at = now()
   where table_id = new.table_id;
  if tg_op = 'UPDATE' and old.table_id is distinct from new.table_id then
    update public.table_activity set version = version + 1, updated_at = now()
     where table_id = old.table_id;
  end if;
  return null;
end $$;
create trigger group_members_activity after insert or update on public.group_members
  for each row execute function private.bump_table_activity();

-- ---------------------------------------------------------------------------
-- Row level security and grants
-- ---------------------------------------------------------------------------
alter table public.libraries enable row level security;
alter table public.floors enable row level security;
alter table public.study_tables enable row level security;
alter table public.table_activity enable row level security;
alter table public.profiles enable row level security;
alter table public.preference_versions enable row level security;
alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.study_records enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reminder_deliveries enable row level security;

-- Supabase grants broad default privileges to anon/authenticated; remove them.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.libraries, public.floors, public.study_tables, public.table_activity to authenticated;
grant select on public.profiles, public.preference_versions, public.group_members,
  public.study_records, public.push_subscriptions to authenticated;

create policy "places readable by signed-in users" on public.libraries for select to authenticated using (true);
create policy "floors readable by signed-in users" on public.floors for select to authenticated using (true);
create policy "tables readable by signed-in users" on public.study_tables for select to authenticated using (true);
create policy "activity readable by signed-in users" on public.table_activity for select to authenticated using (true);
create policy "own profile" on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy "own preference history" on public.preference_versions for select to authenticated using (user_id = (select auth.uid()));
create policy "own memberships" on public.group_members for select to authenticated using (user_id = (select auth.uid()));
create policy "own study records" on public.study_records for select to authenticated using (user_id = (select auth.uid()));
create policy "own push subscriptions" on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
-- study_groups and reminder_deliveries: no client policies (definer functions only).

-- Realtime: activity signals for everyone signed in; own membership rows (RLS-filtered).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.table_activity;
    alter publication supabase_realtime add table public.group_members;
  end if;
end $$;
