-- "Remove My History", "Delete My Involvement" and account deletion.
--
-- 1. leave_game and leave_all_games found the caller's own seat with
--    `player_name is null`. Seats created by add_player_to_session_verified
--    and seats converted by claim_guest_profile keep player_name set, so
--    those were skipped. A seat is the caller's own when they own it and it
--    carries no guest ids; player_name plays no part. Anonymized seats also
--    drop scored_by_user_id, so the row no longer points at the account.
--
-- 2. session_scores.owner_user_id cascaded on profile delete (20260427280000).
--    Guest seats carry owner_user_id = the person who entered them, so
--    deleting that person's profile removed those guests' seats from finished
--    games. The key now sets owner_user_id to null instead. It is added NOT
--    VALID, so rows that already point at a missing profile do not stop the
--    migration; the delete action applies either way. The scored_by default
--    trigger stops refilling an editor that an update cleared, which would
--    otherwise make the profile delete fail.
--
-- 3. delete_account_data(p_user_id) does every database step of account
--    deletion in one transaction. The delete-account edge function calls it
--    and then removes the auth user. Before, the function made about twenty
--    separate requests, so a failure part-way left a half-deleted account.
--    Finished games keep their seats: the user's own seat becomes anonymous,
--    and guest seats they entered stay with no owner.
--
-- 4. game_sessions.created_by cascaded on profile delete in production, so
--    deleting an account removed every game that account created, finished
--    ones included, together with every other player's seat in them. The key
--    now sets created_by to null instead (the column becomes nullable).
--    Every creator-only function refuses a game with no creator ("Session
--    not found") before it compares the caller, and the creator policies
--    compare with =, so nobody inherits the host's rights. delete_account_data
--    removes the user's unfinished games first, so through the app only
--    finished games are left without a creator. A profile deleted any other
--    way (for example from the Supabase dashboard) also leaves that user's
--    unfinished games without one.

-- ---------- 0. Finished games outlive their creator ----------

do $$
declare
  existing_key record;
begin
  for existing_key in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.contype = 'f'
      and con.conrelid = 'public.game_sessions'::regclass
      and att.attname = 'created_by'
  loop
    execute format('alter table public.game_sessions drop constraint %I', existing_key.conname);
  end loop;
end;
$$;

alter table public.game_sessions
  alter column created_by drop not null;

alter table public.game_sessions
  add constraint game_sessions_created_by_fkey
  foreign key (created_by)
  references public.profiles(id)
  on delete set null
  not valid;

-- ---------- 1. Leave flows ----------

create or replace function public.leave_game(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'User not authenticated';
  end if;

  update public.session_scores ss
  set
    owner_user_id = null,
    scored_by_user_id = null,
    player_name = null,
    recap_player_name = 'Mx. Doe',
    recap_player_id = 'Mx. Doe',
    included_in_stats = false,
    updated_at = now()
  where ss.session_id = p_session_id
    and ss.owner_user_id = auth.uid()
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and coalesce(ss.game_locked, false);

  if found then
    delete from public.session_players
    where session_id = p_session_id
      and user_id = auth.uid();

    return;
  end if;

  delete from public.session_scores ss
  where ss.session_id = p_session_id
    and ss.owner_user_id = auth.uid()
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and not coalesce(ss.game_locked, false);

  delete from public.session_players
  where session_id = p_session_id
    and user_id = auth.uid();
end;
$$;

revoke all on function public.leave_game(uuid) from public, anon;
grant execute on function public.leave_game(uuid) to authenticated, service_role;

create or replace function public.leave_all_games()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'User not authenticated';
  end if;

  update public.session_scores ss
  set
    owner_user_id = null,
    scored_by_user_id = null,
    player_name = null,
    recap_player_name = 'Mx. Doe',
    recap_player_id = 'Mx. Doe',
    included_in_stats = false,
    updated_at = now()
  where ss.owner_user_id = auth.uid()
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and coalesce(ss.game_locked, false);

  delete from public.session_scores ss
  where ss.owner_user_id = auth.uid()
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and not coalesce(ss.game_locked, false);

  delete from public.session_players
  where user_id = auth.uid();
end;
$$;

revoke all on function public.leave_all_games() from public, anon;
grant execute on function public.leave_all_games() to authenticated, service_role;

-- ---------- 2. owner_user_id: set null on profile delete ----------

do $$
declare
  existing_key record;
begin
  for existing_key in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.contype = 'f'
      and con.conrelid = 'public.session_scores'::regclass
      and att.attname = 'owner_user_id'
  loop
    execute format('alter table public.session_scores drop constraint %I', existing_key.conname);
  end loop;
end;
$$;

alter table public.session_scores
  add constraint session_scores_owner_user_id_fkey
  foreign key (owner_user_id)
  references public.profiles(id)
  on delete set null
  not valid;

-- The scored_by default (20260427250000) refilled scored_by_user_id from
-- owner_user_id on every update that left it null. With both keys now set
-- null on profile delete, that refill put the deleted profile's id straight
-- back into scored_by_user_id, and the delete failed on its key. Only rows
-- that never had an editor are filled in now; an update that clears it on
-- purpose (the key's SET NULL, the leave flows) keeps it clear.
create or replace function public.session_scores_default_scored_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.scored_by_user_id is null
    and (tg_op = 'INSERT' or old.scored_by_user_id is null)
  then
    new.scored_by_user_id := new.owner_user_id;
  end if;
  return new;
end;
$$;

-- ---------- 3. delete_account_data ----------

create or replace function public.delete_account_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_ids uuid[];
  v_guest_ids uuid[];
begin
  if p_user_id is null then
    raise exception 'Missing user id';
  end if;

  -- Games this user created that never finished go entirely.
  select coalesce(array_agg(gs.id), '{}'::uuid[])
  into v_session_ids
  from public.game_sessions gs
  where gs.created_by = p_user_id
    and not exists (
      select 1
      from public.session_scores ss
      where ss.session_id = gs.id
        and coalesce(ss.game_locked, false)
    );

  if cardinality(v_session_ids) > 0 then
    delete from public.player_scores where session_id = any (v_session_ids);
    delete from public.session_scores where session_id = any (v_session_ids);
    delete from public.session_players where session_id = any (v_session_ids);
    delete from public.game_sessions where id = any (v_session_ids);
  end if;

  -- Guests this user created. Their seats in finished games stay, detached
  -- from the guest; a detached row with no guest entry id also loses its
  -- owner, or it would look like a second seat for whoever entered it.
  select coalesce(array_agg(gp.id), '{}'::uuid[])
  into v_guest_ids
  from public.guest_profiles gp
  where gp.owner_user_id = p_user_id;

  if cardinality(v_guest_ids) > 0 then
    delete from public.player_scores where guest_profile_id = any (v_guest_ids);

    update public.session_scores ss
    set
      guest_profile_id = null,
      owner_user_id = case when ss.guest_entry_id is null then null else ss.owner_user_id end,
      scored_by_user_id = case when ss.guest_entry_id is null then null else ss.scored_by_user_id end,
      included_in_stats = false,
      updated_at = now()
    where ss.guest_profile_id = any (v_guest_ids)
      and coalesce(ss.game_locked, false);

    delete from public.session_scores ss
    where ss.guest_profile_id = any (v_guest_ids)
      and not coalesce(ss.game_locked, false);
  end if;

  delete from public.player_scores
  where user_id = p_user_id
     or owner_user_id = p_user_id;

  -- This user's own seats: anonymous in finished games, removed elsewhere.
  update public.session_scores ss
  set
    owner_user_id = null,
    scored_by_user_id = null,
    player_name = null,
    recap_player_name = 'Mx. Doe',
    recap_player_id = 'Mx. Doe',
    included_in_stats = false,
    updated_at = now()
  where ss.owner_user_id = p_user_id
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and coalesce(ss.game_locked, false);

  delete from public.session_scores ss
  where ss.owner_user_id = p_user_id
    and ss.guest_profile_id is null
    and ss.guest_entry_id is null
    and not coalesce(ss.game_locked, false);

  -- Guest seats this user entered: kept in finished games with no owner,
  -- removed from games still in progress.
  update public.session_scores ss
  set
    owner_user_id = null,
    scored_by_user_id = case when ss.scored_by_user_id = p_user_id then null else ss.scored_by_user_id end,
    updated_at = now()
  where ss.owner_user_id = p_user_id
    and (ss.guest_profile_id is not null or ss.guest_entry_id is not null)
    and coalesce(ss.game_locked, false);

  delete from public.session_scores ss
  where ss.owner_user_id = p_user_id
    and (ss.guest_profile_id is not null or ss.guest_entry_id is not null)
    and not coalesce(ss.game_locked, false);

  delete from public.session_players where user_id = p_user_id;

  update public.guest_profiles
  set linked_user_id = null
  where linked_user_id = p_user_id;

  delete from public.guest_profiles where owner_user_id = p_user_id;
  delete from public.solo_game_results where owner_user_id = p_user_id;

  -- Finished games this user created stay; game_sessions_created_by_fkey
  -- clears their creator when the profile goes.
  delete from public.profiles where id = p_user_id;
end;
$$;

revoke all on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;
