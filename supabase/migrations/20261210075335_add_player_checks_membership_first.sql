-- add_player_to_session_verified: check the caller's seat before the password.
--
-- The previous version compared the target player's password before checking
-- that the caller belonged to the session, and gave a different error for a
-- wrong password than for a session the caller is not in. Now:
--
--   * Membership (session_players row or session creator) is checked first,
--     so the password is only compared for someone already at that table.
--   * A missing session, a session the caller is not in, a missing target
--     account and a wrong password all raise the same message.
--   * Adding a player to a finished game is refused with the VSFIN
--     "game finished" error. This function is SECURITY DEFINER, so the
--     session_scores write guard (20261210120200) does not see its insert;
--     the check has to live here.
--
-- Everything after the password check (duplicate seat, 5-player cap, the
-- insert and the returned payload) is unchanged from 20260427290000.

create or replace function public.add_player_to_session_verified(
  p_session_id uuid,
  p_target_user_id uuid,
  p_target_password text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_target_display_name text;
  v_target_player_id text;
  v_existing_score_id uuid;
  v_player_count integer;
  v_new_score_id uuid;
  v_target_encrypted_password text;
  v_not_added_message constant text :=
    'Could not add that player. Check their password and try again.';
begin
  v_caller := auth.uid();
  if v_caller is null then
    raise exception 'Not authenticated';
  end if;

  if p_session_id is null then
    raise exception 'Missing session id';
  end if;

  if p_target_user_id is null then
    raise exception 'Missing target player';
  end if;

  if p_target_user_id = v_caller then
    raise exception 'You are already in this game - no need to add yourself.';
  end if;

  if p_target_password is null or btrim(p_target_password) = '' then
    raise exception 'Password is required to add this player.';
  end if;

  -- Caller must be in the session or have created it. A session that does
  -- not exist fails here too, with the same message as a wrong password.
  if not (
    exists (
      select 1
      from public.session_players sp
      where sp.session_id = p_session_id
        and sp.user_id = v_caller
    )
    or exists (
      select 1
      from public.game_sessions gs
      where gs.id = p_session_id
        and gs.created_by = v_caller
    )
  ) then
    raise exception '%', v_not_added_message;
  end if;

  if exists (
    select 1
    from public.session_scores ss
    where ss.session_id = p_session_id
      and coalesce(ss.game_locked, false)
  ) then
    raise exception 'This game is finished. Ask the host to reopen it before changing scores.'
      using errcode = 'VSFIN';
  end if;

  select au.encrypted_password
  into v_target_encrypted_password
  from auth.users au
  where au.id = p_target_user_id;

  if v_target_encrypted_password is null
    or v_target_encrypted_password <> extensions.crypt(p_target_password, v_target_encrypted_password)
  then
    raise exception '%', v_not_added_message;
  end if;

  select p.display_name, p.public_player_id
  into v_target_display_name, v_target_player_id
  from public.profiles p
  where p.id = p_target_user_id;

  if v_target_display_name is null then
    raise exception 'That player profile no longer exists.';
  end if;

  -- Don't double-add.
  select ss.id
  into v_existing_score_id
  from public.session_scores ss
  where ss.session_id = p_session_id
    and ss.owner_user_id = p_target_user_id
  limit 1;

  if v_existing_score_id is not null then
    raise exception 'That player is already in this game.';
  end if;

  -- Cap at 5 players.
  select count(distinct coalesce(ss.owner_user_id::text, ss.guest_profile_id::text))
  into v_player_count
  from public.session_scores ss
  where ss.session_id = p_session_id
    and (ss.owner_user_id is not null or ss.guest_profile_id is not null);

  if v_player_count >= 5 then
    raise exception 'Games can have at most 5 players.';
  end if;

  -- Insert. owner_user_id = the linked player so stats follow them;
  -- scored_by_user_id = the caller so the adder retains edit rights.
  insert into public.session_scores (
    session_id,
    owner_user_id,
    scored_by_user_id,
    player_name,
    inputs,
    score_total,
    game_locked,
    included_in_stats
  )
  values (
    p_session_id,
    p_target_user_id,
    v_caller,
    v_target_display_name,
    '{}'::jsonb,
    0,
    false,
    false
  )
  returning id into v_new_score_id;

  return jsonb_build_object(
    'score_id', v_new_score_id,
    'session_id', p_session_id,
    'target_user_id', p_target_user_id,
    'display_name', v_target_display_name,
    'public_player_id', v_target_player_id
  );
end;
$$;

revoke all on function public.add_player_to_session_verified(uuid, uuid, text) from public, anon;
grant execute on function public.add_player_to_session_verified(uuid, uuid, text) to authenticated;
