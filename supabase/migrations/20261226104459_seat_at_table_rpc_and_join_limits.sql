-- Joining a table: one request, with limits.
--
--   * seat_me_at_table(join_code, display_name): what the browser join calls.
--     Creates or names the caller's profile and seats them, in one round
--     trip. Calling it again changes nothing.
--   * join_session_by_code(join_code): same signature and result as before,
--     now with the same rules, for the app builds that call it.
--   * remove_player_from_session(session_id, user_id): the host clears a seat
--     someone joined. Someone who joins twice (a private tab, a second
--     browser) leaves an empty seat behind, and finish_game waits for every
--     seat to save.
--
-- Rules for both ways to join:
--   * Someone already at the table always gets the table back, finished or
--     full, so scanning the code again is safe.
--   * A finished game refuses new people (VSFIN).
--   * A table with five seats refuses new people (VSFUL). A seat is anyone
--     who joined, any player added by someone else, and any guest. The
--     expected player count is not a limit: the host may have guessed low.
--   * Wrong codes are counted: 10 in 10 minutes per user, 100 in 10 minutes
--     per network address, then VSLIM. An anonymous user costs nothing to
--     make, which is why the address counts too. It is stored as a hash and
--     removed within a day. There are 32^6 (about a billion) codes.
--
-- The error codes reach the app as `code`, like VSFIN does today.

create or replace function private.session_seat_count(p_session_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  -- The same seats finish_game waits for.
  select (
    (select count(*) from public.session_players sp where sp.session_id = p_session_id)
    + (
      select count(*)
      from public.session_scores ss
      where ss.session_id = p_session_id
        and (
          ss.guest_profile_id is not null
          or ss.guest_entry_id is not null
          or not exists (
            select 1 from public.session_players sp
            where sp.session_id = ss.session_id and sp.user_id = ss.owner_user_id
          )
        )
    )
  )::integer
$$;

-- Seats one user. True when they were not at the table before.
create or replace function private.seat_user_at_session(p_session_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.session_players sp
    where sp.session_id = p_session_id and sp.user_id = p_user_id
  ) then
    return false;
  end if;

  -- The lock finish_game and first saves take (20261212062752), so two people
  -- cannot take the last seat, and nobody joins while the game is finishing.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('valeria-score:seat-finalization:' || p_session_id::text, 0)
  );

  -- A player someone else added has a score row and no session_players row.
  -- They already hold a seat, so neither limit applies to them.
  if not exists (
    select 1 from public.session_scores ss
    where ss.session_id = p_session_id
      and ss.owner_user_id = p_user_id
      and ss.guest_profile_id is null
      and ss.guest_entry_id is null
  ) then
    if exists (
      select 1 from public.session_scores ss
      where ss.session_id = p_session_id and coalesce(ss.game_locked, false)
    ) then
      raise exception 'This game is finished, so nobody else can join it.'
        using errcode = 'VSFIN';
    end if;

    if private.session_seat_count(p_session_id) >= 5
      and not exists (
        select 1 from public.session_players sp
        where sp.session_id = p_session_id and sp.user_id = p_user_id
      )
    then
      raise exception 'This table is full. Games can have at most 5 players.'
        using errcode = 'VSFUL';
    end if;
  end if;

  insert into public.session_players (session_id, user_id)
  values (p_session_id, p_user_id)
  on conflict do nothing;

  return found;
end;
$$;

-- The caller's address as Cloudflare reports it (it overwrites whatever the
-- client sent), hashed. Null outside an API request.
create or replace function private.request_address_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(extensions.digest(address, 'sha256'), 'hex')
  from (
    select nullif(btrim(
      nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip'
    ), '') as address
  ) as request
  where address is not null
$$;

-- Looks a code up and seats the user. Null when no table has the code.
create or replace function private.join_session(p_join_code text, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_join_code text;
  v_address text := private.request_address_key();
  v_session public.game_sessions%rowtype;
  v_joined boolean;
begin
  v_join_code := upper(regexp_replace(coalesce(p_join_code, ''), '[^A-Za-z0-9]', '', 'g'));

  if length(v_join_code) <> 6 then
    raise exception 'Enter the 6-character join code.';
  end if;

  if private.attempts_used_up('join-code:user', p_user_id::text, 10, interval '10 minutes')
    or private.attempts_used_up('join-code:address', v_address, 100, interval '10 minutes')
  then
    raise exception 'Too many wrong codes. Wait a few minutes, then try again.'
      using errcode = 'VSLIM';
  end if;

  select gs.* into v_session
  from public.game_sessions gs
  where gs.join_code = v_join_code
  order by gs.created_at desc, gs.id
  limit 1;

  if not found then
    -- Returning, not raising, keeps the attempt.
    perform private.log_attempt('join-code:user', p_user_id::text);
    perform private.log_attempt('join-code:address', v_address);
    return null;
  end if;

  v_joined := private.seat_user_at_session(v_session.id, p_user_id);

  return jsonb_build_object(
    'id', v_session.id,
    'join_code', v_session.join_code,
    'created_by', v_session.created_by,
    'joined', v_joined
  );
end;
$$;

revoke all on function private.session_seat_count(uuid) from public, anon, authenticated;
revoke all on function private.seat_user_at_session(uuid, uuid) from public, anon, authenticated;
revoke all on function private.request_address_key() from public, anon, authenticated;
revoke all on function private.join_session(text, uuid) from public, anon, authenticated;

create or replace function public.join_session_by_code(p_join_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'User not authenticated';
  end if;

  return private.join_session(p_join_code, v_user_id) - 'joined';
end;
$$;

revoke all on function public.join_session_by_code(text) from public, anon;
grant execute on function public.join_session_by_code(text) to authenticated, service_role;

create or replace function public.seat_me_at_table(
  p_join_code text,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := private.clean_display_name(p_display_name);
  v_current_name text;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'User not authenticated';
  end if;

  insert into public.profiles (id, display_name)
  values (v_user_id, coalesce(v_name, 'Player'))
  on conflict (id) do nothing;

  select nullif(btrim(p.display_name), '')
  into v_current_name
  from public.profiles p
  where p.id = v_user_id;

  -- Someone without an account is called what they typed. A registered
  -- player keeps their name; it is only filled in if it was blank.
  if v_current_name is null
    or (v_name is not null and v_name is distinct from v_current_name and public.is_anonymous_caller())
  then
    update public.profiles p
    set display_name = coalesce(v_name, 'Player'), updated_at = now()
    where p.id = v_user_id
    returning p.display_name into v_current_name;
  end if;

  v_result := private.join_session(p_join_code, v_user_id);
  if v_result is null then
    return null;
  end if;

  return v_result || jsonb_build_object('display_name', v_current_name);
end;
$$;

revoke all on function public.seat_me_at_table(text, text) from public, anon;
grant execute on function public.seat_me_at_table(text, text) to authenticated, service_role;

create or replace function public.remove_player_from_session(
  p_session_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_creator uuid;
begin
  if auth.uid() is null then
    raise exception 'User not authenticated';
  end if;

  select gs.created_by into session_creator
  from public.game_sessions gs
  where gs.id = p_session_id;

  -- A game with no creator, a missing one and someone else's read the same.
  if session_creator is null then
    raise exception 'Only the host can remove players from this game.'
      using errcode = '42501';
  end if;

  if session_creator <> auth.uid() then
    raise exception 'Only the host can remove players from this game.'
      using errcode = '42501';
  end if;

  if p_user_id is null or p_user_id = session_creator then
    raise exception 'The host cannot be removed from their own game.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('valeria-score:seat-finalization:' || p_session_id::text, 0)
  );

  if exists (
    select 1 from public.session_scores ss
    where ss.session_id = p_session_id and coalesce(ss.game_locked, false)
  ) then
    raise exception 'This game is finished. Reopen it before removing a player.'
      using errcode = 'VSFIN';
  end if;

  delete from public.session_scores ss
  where ss.session_id = p_session_id
    and ss.owner_user_id = p_user_id
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null;

  delete from public.session_players sp
  where sp.session_id = p_session_id and sp.user_id = p_user_id;
end;
$$;

revoke all on function public.remove_player_from_session(uuid, uuid) from public, anon;
grant execute on function public.remove_player_from_session(uuid, uuid) to authenticated, service_role;
