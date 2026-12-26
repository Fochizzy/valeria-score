-- STAND-IN SCHEMA. NOT A COPY OF THE PRODUCTION DATABASE.
--
-- Used only by the local database tests in supabase/tests. The core
-- tables (profiles, game_sessions, session_players, session_scores,
-- guest_profiles, player_scores) and a few functions predate the repo's
-- migration history, so no migration creates them. This file rebuilds just
-- enough of them for every migration in supabase/migrations to replay.
--
-- Where each part comes from:
-- - Table columns, foreign keys and unique indexes: copied by hand from a
--   read-only report of the production schema on 2026-12-10, minus the
--   columns that later migrations add themselves. Not a dump; re-check them
--   if the production schema changes outside the migrations.
-- - RLS switches and the functions at the end: reconstructed from what the
--   migrations and the app expect. The delete_* bodies are stubs or
--   simplified, and later migrations replace them.
-- - The Supabase pieces (anon/authenticated/service_role roles, auth.users,
--   auth.uid() from JWT claims, the extensions schema): minimal imitations
--   of what a Supabase project provides.
--
-- It holds no production data.

-- PostgreSQL roles are shared between databases in a test cluster.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end;
$$;

create schema auth;
create schema extensions;
create extension pgcrypto with schema extensions;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  encrypted_password text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  is_anonymous boolean not null default false,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now()
);

create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create function auth.uid() returns uuid
language sql stable
as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    ),
    ''
  )::uuid
$$;

create function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create function auth.role() returns text
language sql stable
as $$ select auth.jwt() ->> 'role' $$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;
grant execute on all functions in schema extensions to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create function public.set_updated_at() returns trigger
language plpgsql
as $$ begin new.updated_at := now(); return new; end; $$;

-- Realtime publishes the tables listed here; migrations add to it.
create publication supabase_realtime;

-- Tables, keys and indexes as production reports them (2026-12-10), minus
-- the columns later migrations add themselves.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  public_player_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz default now()
);

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  join_code text not null,
  session_name text,
  status text not null default 'active',
  created_at timestamptz not null default now()
);
create unique index game_sessions_join_code_key on public.game_sessions (join_code);

create table public.session_players (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (session_id, user_id)
);

create table public.guest_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  created_by_user_id uuid,
  display_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notes text,
  contact_email text,
  public_player_id text,
  linked_user_id uuid references public.profiles(id) on delete set null
);

create table public.session_scores (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  owner_user_id uuid,
  guest_profile_id uuid,
  guest_entry_id uuid,
  player_name text,
  duke_slug text,
  inputs jsonb not null default '{}'::jsonb,
  score_total integer not null default 0,
  game_locked boolean not null default false,
  included_in_stats boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.player_scores (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  duke_slug text not null default 'unknown',
  inputs jsonb not null default '{}'::jsonb,
  total_score integer not null default 0,
  updated_at timestamptz not null default now(),
  score_payload jsonb,
  guest_name text,
  is_guest boolean not null default false,
  owner_user_id uuid references auth.users(id) on delete set null,
  guest_profile_id uuid references public.guest_profiles(id) on delete cascade,
  game_locked boolean not null default false,
  final_rank integer,
  player_count integer,
  placement integer,
  is_winner boolean not null default false,
  included_in_stats boolean not null default false
);

alter table public.profiles enable row level security;
alter table public.game_sessions enable row level security;
alter table public.session_players enable row level security;
alter table public.guest_profiles enable row level security;
alter table public.session_scores enable row level security;
alter table public.player_scores enable row level security;

-- Functions that exist in production but no migration creates; later
-- migrations grant, call or replace them.
create function public.is_session_member(target_session_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.session_players sp
    where sp.session_id = target_session_id and sp.user_id = auth.uid()
  )
$$;
create function public.delete_game(p_session_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$ begin raise exception 'stub'; end; $$;
create function public.delete_guest_profile(p_guest_profile_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$ begin raise exception 'stub'; end; $$;
create function public.delete_my_profile() returns void
language plpgsql security definer set search_path = ''
as $$ begin delete from public.profiles where id = auth.uid(); end; $$;
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
