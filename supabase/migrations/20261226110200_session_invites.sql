-- Inviting a registered player, instead of typing their password.
--
-- The host picks a player from search_addable_profiles and invites them. The
-- player sees "X invited you to table CODE" in their own app and accepts or
-- declines there. Accepting seats them exactly as the join code would.
--
--   invite_player_to_session(session_id, target_user_id)   host
--   list_session_invites(session_id)                       host
--   cancel_session_invite(invite_id)                       host
--   list_my_session_invites()                              invited player
--   respond_to_session_invite(invite_id, accept, block)    invited player
--   list_invite_blocks(), remove_invite_block(user_id)     whoever blocked
--
-- Every write goes through these functions; the table itself is read-only to
-- the app, and only so realtime can tell each side that a row changed.
--
-- Limits: an invitation lasts 24 hours. A host can have 8 open per table,
-- send 20 an hour, and send the same person 5 a day. Someone who declined is
-- not invited to that table again; they can still use the code.
--
-- Nobody is told they were blocked. An invitation from a blocked player, or
-- one past the 10 open invitations a person can have, is stored as
-- `suppressed`: the sender sees it waiting like any other until it expires,
-- and the other person never sees it.

create table if not exists public.session_invites (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  inviter_user_id uuid not null references public.profiles(id) on delete cascade,
  invitee_user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending'
    constraint session_invites_status_check
    check (status in ('pending', 'accepted', 'declined', 'canceled', 'expired')),
  suppressed boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  responded_at timestamptz,
  constraint session_invites_not_self check (inviter_user_id <> invitee_user_id)
);

create unique index if not exists session_invites_one_pending
  on public.session_invites (session_id, invitee_user_id)
  where status = 'pending';
create index if not exists session_invites_invitee_idx
  on public.session_invites (invitee_user_id, status);
create index if not exists session_invites_inviter_idx
  on public.session_invites (inviter_user_id, created_at);

create table if not exists private.invite_blocks (
  blocker_user_id uuid not null references public.profiles(id) on delete cascade,
  blocked_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_user_id, blocked_user_id)
);
create index if not exists invite_blocks_blocked_idx
  on private.invite_blocks (blocked_user_id);

revoke all on table private.invite_blocks from public, anon, authenticated;

alter table public.session_invites enable row level security;

-- `suppressed` is left out of the grant: reading it would tell a sender they
-- were blocked.
revoke all on table public.session_invites from public, anon, authenticated;
grant select (
  id, session_id, inviter_user_id, invitee_user_id, status, created_at, expires_at, responded_at
) on public.session_invites to authenticated;
grant all on table public.session_invites to service_role;

drop policy if exists session_invites_select_own on public.session_invites;
create policy session_invites_select_own on public.session_invites
for select to authenticated
using (
  inviter_user_id = (select auth.uid())
  or (invitee_user_id = (select auth.uid()) and not suppressed)
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'session_invites'
    )
  then
    alter publication supabase_realtime add table public.session_invites;
  end if;
end;
$$;

-- ---------- Host ----------

create or replace function public.invite_player_to_session(
  p_session_id uuid,
  p_target_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_invite public.session_invites%rowtype;
  v_suppressed boolean;
begin
  if v_caller is null then
    raise exception 'User not authenticated';
  end if;

  if public.is_anonymous_caller() then
    raise exception 'Create an account to invite players.' using errcode = '42501';
  end if;

  -- One message for a missing table and someone else's table.
  if not exists (
    select 1 from public.game_sessions gs
    where gs.id = p_session_id and gs.created_by = v_caller
  ) then
    raise exception 'Only the host can invite players. Share the join code instead.'
      using errcode = '42501';
  end if;

  if p_target_user_id = v_caller then
    raise exception 'You are already in this game.';
  end if;

  if exists (
    select 1 from public.session_scores ss
    where ss.session_id = p_session_id and coalesce(ss.game_locked, false)
  ) then
    raise exception 'This game is finished. Reopen it before inviting players.'
      using errcode = 'VSFIN';
  end if;

  -- An unknown id and an anonymous player read the same.
  if p_target_user_id is null
    or not exists (select 1 from public.profiles p where p.id = p_target_user_id)
    or private.is_anonymous_account(p_target_user_id)
  then
    raise exception 'That player cannot be invited. Share the join code instead.';
  end if;

  if exists (
    select 1 from public.session_players sp
    where sp.session_id = p_session_id and sp.user_id = p_target_user_id
  ) or exists (
    select 1 from public.session_scores ss
    where ss.session_id = p_session_id
      and ss.owner_user_id = p_target_user_id
      and ss.guest_profile_id is null
      and ss.guest_entry_id is null
  ) then
    raise exception 'That player is already in this game.';
  end if;

  if private.session_seat_count(p_session_id) >= 5 then
    raise exception 'This table is full. Games can have at most 5 players.'
      using errcode = 'VSFUL';
  end if;

  -- One sender at a time, so the counts below hold.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('valeria-score:invites:' || v_caller::text, 0)
  );

  update public.session_invites si
  set status = 'expired'
  where si.inviter_user_id = v_caller
    and si.status = 'pending'
    and si.expires_at <= now();

  select si.* into v_invite
  from public.session_invites si
  where si.session_id = p_session_id
    and si.invitee_user_id = p_target_user_id
    and si.status = 'pending';

  if found then
    return jsonb_build_object(
      'invite_id', v_invite.id, 'status', v_invite.status, 'expires_at', v_invite.expires_at
    );
  end if;

  if exists (
    select 1 from public.session_invites si
    where si.session_id = p_session_id
      and si.invitee_user_id = p_target_user_id
      and si.status = 'declined'
  ) then
    raise exception 'They declined this invitation. If they change their mind, share the join code.';
  end if;

  if (
    select count(*) from public.session_invites si
    where si.session_id = p_session_id and si.status = 'pending'
  ) >= 8
    or (
      select count(*) from public.session_invites si
      where si.inviter_user_id = v_caller and si.created_at > now() - interval '1 hour'
    ) >= 20
    or (
      select count(*) from public.session_invites si
      where si.inviter_user_id = v_caller
        and si.invitee_user_id = p_target_user_id
        and si.created_at > now() - interval '1 day'
    ) >= 5
  then
    raise exception 'Too many invitations for now. Share the join code instead.'
      using errcode = 'VSLIM';
  end if;

  v_suppressed := exists (
    select 1 from private.invite_blocks ib
    where ib.blocker_user_id = p_target_user_id and ib.blocked_user_id = v_caller
  ) or (
    select count(*) from public.session_invites si
    where si.invitee_user_id = p_target_user_id
      and si.status = 'pending'
      and si.expires_at > now()
      and not si.suppressed
  ) >= 10;

  insert into public.session_invites (session_id, inviter_user_id, invitee_user_id, suppressed)
  values (p_session_id, v_caller, p_target_user_id, v_suppressed)
  returning * into v_invite;

  return jsonb_build_object(
    'invite_id', v_invite.id, 'status', v_invite.status, 'expires_at', v_invite.expires_at
  );
end;
$$;

create or replace function public.list_session_invites(p_session_id uuid)
returns table (
  invite_id uuid,
  player_name text,
  public_player_id text,
  status text,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    latest.id,
    coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.public_player_id), ''), 'Player'),
    p.public_player_id,
    case when latest.status = 'pending' and latest.expires_at <= now() then 'expired' else latest.status end,
    latest.expires_at
  from (
    select distinct on (si.invitee_user_id) si.*
    from public.session_invites si
    join public.game_sessions gs on gs.id = si.session_id
    where si.session_id = p_session_id
      and gs.created_by = (select auth.uid())
    order by si.invitee_user_id, si.created_at desc
  ) latest
  join public.profiles p on p.id = latest.invitee_user_id
  where latest.status <> 'canceled'
  order by latest.created_at
$$;

create or replace function public.cancel_session_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'User not authenticated';
  end if;

  update public.session_invites si
  set status = 'canceled', responded_at = now()
  where si.id = p_invite_id
    and si.inviter_user_id = auth.uid()
    and si.status = 'pending';

  if not found then
    raise exception 'That invitation is no longer open.';
  end if;
end;
$$;

-- ---------- Invited player ----------

create or replace function public.list_my_session_invites()
returns table (
  invite_id uuid,
  join_code text,
  inviter_user_id uuid,
  inviter_name text,
  inviter_player_id text,
  created_at timestamptz,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    si.id,
    gs.join_code,
    si.inviter_user_id,
    coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.public_player_id), ''), 'A player'),
    p.public_player_id,
    si.created_at,
    si.expires_at
  from public.session_invites si
  join public.game_sessions gs on gs.id = si.session_id
  join public.profiles p on p.id = si.inviter_user_id
  where si.invitee_user_id = (select auth.uid())
    and si.status = 'pending'
    and not si.suppressed
    and si.expires_at > now()
    and not exists (
      select 1 from public.session_scores ss
      where ss.session_id = si.session_id and coalesce(ss.game_locked, false)
    )
    and not exists (
      select 1 from public.session_players sp
      where sp.session_id = si.session_id and sp.user_id = si.invitee_user_id
    )
  order by si.created_at desc
$$;

create or replace function public.respond_to_session_invite(
  p_invite_id uuid,
  p_accept boolean,
  p_block_inviter boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_invite public.session_invites%rowtype;
  v_session public.game_sessions%rowtype;
begin
  if v_caller is null then
    raise exception 'User not authenticated';
  end if;

  select si.* into v_invite
  from public.session_invites si
  where si.id = p_invite_id
    and si.invitee_user_id = v_caller
    and not si.suppressed
  for update;

  -- One message for someone else's invitation, a missing one, a canceled
  -- one and an expired one.
  if not found
    or v_invite.status <> 'pending'
    or v_invite.expires_at <= now()
  then
    -- A second tap on Accept, after the first one worked.
    if v_invite.status = 'accepted' and coalesce(p_accept, false) and exists (
      select 1 from public.session_players sp
      where sp.session_id = v_invite.session_id and sp.user_id = v_caller
    ) then
      select gs.* into v_session from public.game_sessions gs where gs.id = v_invite.session_id;
      return jsonb_build_object(
        'status', 'accepted',
        'id', v_session.id,
        'join_code', v_session.join_code,
        'created_by', v_session.created_by
      );
    end if;
    raise exception 'That invitation is no longer open.';
  end if;

  if not coalesce(p_accept, false) then
    update public.session_invites si
    set status = 'declined', responded_at = now()
    where si.id = v_invite.id;

    if coalesce(p_block_inviter, false) then
      insert into private.invite_blocks (blocker_user_id, blocked_user_id)
      values (v_caller, v_invite.inviter_user_id)
      on conflict do nothing;

      update public.session_invites si
      set suppressed = true
      where si.invitee_user_id = v_caller
        and si.inviter_user_id = v_invite.inviter_user_id
        and si.status = 'pending';
    end if;

    return jsonb_build_object('status', 'declined');
  end if;

  perform private.seat_user_at_session(v_invite.session_id, v_caller);

  update public.session_invites si
  set status = 'accepted', responded_at = now()
  where si.id = v_invite.id;

  select gs.* into v_session from public.game_sessions gs where gs.id = v_invite.session_id;

  return jsonb_build_object(
    'status', 'accepted',
    'id', v_session.id,
    'join_code', v_session.join_code,
    'created_by', v_session.created_by
  );
end;
$$;

create or replace function public.list_invite_blocks()
returns table (user_id uuid, player_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    ib.blocked_user_id,
    coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.public_player_id), ''), 'Player')
  from private.invite_blocks ib
  join public.profiles p on p.id = ib.blocked_user_id
  where ib.blocker_user_id = (select auth.uid())
  order by ib.created_at desc
$$;

create or replace function public.remove_invite_block(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.invite_blocks ib
  where ib.blocker_user_id = (select auth.uid()) and ib.blocked_user_id = p_user_id
$$;

do $$
declare
  routine regprocedure;
begin
  foreach routine in array array[
    'public.invite_player_to_session(uuid,uuid)'::regprocedure,
    'public.list_session_invites(uuid)'::regprocedure,
    'public.cancel_session_invite(uuid)'::regprocedure,
    'public.list_my_session_invites()'::regprocedure,
    'public.respond_to_session_invite(uuid,boolean,boolean)'::regprocedure,
    'public.list_invite_blocks()'::regprocedure,
    'public.remove_invite_block(uuid)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public, anon', routine);
    execute format('grant execute on function %s to authenticated, service_role', routine);
  end loop;
end;
$$;
