-- Additive groundwork for scoping game_sessions and session_players reads to
-- the people at the table (the policies themselves change in the next
-- migration, 20261210120100). Nothing here changes existing access, so this
-- file can be applied before the app update that calls join_session_by_code.
--
--   1. can_access_game_session(session_id): true when the caller created the
--      session, has a session_players row in it, or owns or edits a score row
--      in it (players added by someone else have a score row but no
--      session_players row). SECURITY DEFINER so RLS policies on
--      session_players and game_sessions can call it without recursing into
--      their own policies.
--   2. join_session_by_code(join_code): the server-side join. Looking a
--      session up by its code needs to read rows the caller cannot see once
--      the policies are scoped, so the lookup and the session_players insert
--      move into one function. An unknown code returns null, matching the
--      old client-side lookup's "no session" result.

create or replace function public.can_access_game_session(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.game_sessions gs
      where gs.id = p_session_id
        and gs.created_by = (select auth.uid())
    )
    or exists (
      select 1
      from public.session_players sp
      where sp.session_id = p_session_id
        and sp.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.session_scores ss
      where ss.session_id = p_session_id
        and (
          ss.owner_user_id = (select auth.uid())
          or ss.scored_by_user_id = (select auth.uid())
        )
    );
$$;

revoke all on function public.can_access_game_session(uuid) from public, anon;
grant execute on function public.can_access_game_session(uuid) to authenticated, service_role;

create or replace function public.join_session_by_code(p_join_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_join_code text;
  v_session_id uuid;
  v_session_join_code text;
  v_session_created_by uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'User not authenticated';
  end if;

  v_join_code := upper(regexp_replace(coalesce(p_join_code, ''), '[^A-Za-z0-9]', '', 'g'));

  if length(v_join_code) <> 6 then
    raise exception 'Enter the 6-character join code.';
  end if;

  select gs.id, gs.join_code, gs.created_by
  into v_session_id, v_session_join_code, v_session_created_by
  from public.game_sessions gs
  where gs.join_code = v_join_code
  order by gs.created_at desc, gs.id
  limit 1;

  if not found then
    return null;
  end if;

  insert into public.session_players (session_id, user_id)
  select v_session_id, v_user_id
  where not exists (
    select 1
    from public.session_players sp
    where sp.session_id = v_session_id
      and sp.user_id = v_user_id
  );

  return jsonb_build_object(
    'id', v_session_id,
    'join_code', v_session_join_code,
    'created_by', v_session_created_by
  );
end;
$$;

revoke all on function public.join_session_by_code(text) from public, anon;
grant execute on function public.join_session_by_code(text) to authenticated, service_role;
