-- What people without an account may do.
--
-- Someone who joins a table from a browser gets a Supabase anonymous user.
-- That user has the same `authenticated` role as a registered player, so
-- every policy and function written for "signed-in" people is open to
-- anyone who scans a code. This migration narrows that before anonymous
-- sign-in is switched on. Registered players keep everything they had, on
-- old and new app builds.
--
-- An anonymous user keeps:
--   * their own profile row (name only), which they cannot delete directly,
--   * joining by code,
--   * their own seat's score at a table they joined,
--   * reading that table: session, players, scores, the players' names, and
--     live updates of those, through the policies from 20261226103916.
--
-- An anonymous user loses:
--   * guest_profiles, player_scores, solo_game_results, push_tokens and every
--     analytics table: no reads, no writes,
--   * creating tables, and entering guest seats,
--   * profile search, adding players by password, claiming guests, making
--     claim codes, and taking a Player ID.
--
-- The rules are RESTRICTIVE policies, which PostgreSQL ANDs with the ones
-- already there, so no existing policy is replaced.
--
-- Anonymous players also stay out of the lists other people see: profile
-- search does not return them, and the player leaderboards do not name them.
-- Their games still count in the duke totals and for everyone else's stats.
--
-- Last, add_player_to_session_verified gets an attempt limit. It compares a
-- password with no limit of its own, so it could be used to guess any
-- account's password. Old builds still call it, so it stays until
-- supabase/migrations-later/retire_add_player_password.sql.

-- ---------- 0. This has to come after the two access migrations ----------

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'session_players'
      and policyname = 'session_players_select_member'
  ) then
    raise exception 'Apply scope_session_rls_to_members first: it replaces every policy on game_sessions, so it would drop the one added here.';
  end if;

  if position('null::text' in pg_get_functiondef('public.claim_guest_profile(text)'::regprocedure)) = 0 then
    raise exception 'Apply require_guest_claim_code first: the one-argument claim still works without a code.';
  end if;
end;
$$;

-- ---------- 1. Helpers ----------

-- Reads the signed claim Supabase puts in every anonymous user's token. After
-- an upgrade to a full account it changes with the next token refresh.
create or replace function public.is_anonymous_caller()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
$$;

revoke all on function public.is_anonymous_caller() from public, anon;
grant execute on function public.is_anonymous_caller() to authenticated, service_role;

-- The same question about any account, from the auth table itself.
create or replace function private.is_anonymous_account(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    where u.id = p_user_id and coalesce(u.is_anonymous, false)
  )
$$;

revoke all on function private.is_anonymous_account(uuid) from public, anon, authenticated;

-- Names typed by people with no account: one line, no control or invisible
-- formatting characters (they can reverse or hide text), 30 characters.
create or replace function private.clean_display_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(left(btrim(regexp_replace(
    regexp_replace(
      regexp_replace(coalesce(p_name, ''), E'[\\u0001-\\u001F\\u007F-\\u009F\\u2028\\u2029]', ' ', 'g'),
      E'[\\u00AD\\u061C\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF]', '', 'g'
    ),
    '\s+', ' ', 'g'
  )), 30)), '')
$$;

revoke all on function private.clean_display_name(text) from public, anon, authenticated;

-- Attempts that have to be counted: wrong join codes and wrong passwords.
-- A row only survives if the function that wrote it returns normally, so
-- callers must return, not raise, after logging one.
create table if not exists private.attempt_log (
  id bigint generated always as identity primary key,
  bucket text not null,
  actor text not null,
  created_at timestamptz not null default now()
);

create index if not exists attempt_log_lookup_idx
  on private.attempt_log (bucket, actor, created_at);
create index if not exists attempt_log_created_at_idx
  on private.attempt_log (created_at);

revoke all on table private.attempt_log from public, anon, authenticated;

-- True when the actor has used up its attempts. Takes a lock per actor, so
-- parallel requests cannot all read the count before any of them adds to it.
create or replace function private.attempts_used_up(
  p_bucket text,
  p_actor text,
  p_max integer,
  p_window interval
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_actor is null then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('valeria-score:attempts:' || p_bucket || ':' || p_actor, 0)
  );

  return (
    select count(*) >= p_max
    from private.attempt_log al
    where al.bucket = p_bucket
      and al.actor = p_actor
      and al.created_at > now() - p_window
  );
end;
$$;

create or replace function private.log_attempt(p_bucket text, p_actor text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_actor is null then
    return;
  end if;

  delete from private.attempt_log where created_at < now() - interval '1 day';
  insert into private.attempt_log (bucket, actor) values (p_bucket, p_actor);
end;
$$;

revoke all on function private.attempts_used_up(text, text, integer, interval) from public, anon, authenticated;
revoke all on function private.log_attempt(text, text) from public, anon, authenticated;

-- ---------- 2. Tables anonymous users have no business in, and hosting ----------

do $$
declare
  closed_table text;
begin
  foreach closed_table in array array[
    'guest_profiles',
    'player_scores',
    'push_tokens',
    'solo_game_results',
    'player_global_stats',
    'player_global_stats_30d',
    'player_duke_stats',
    'player_duke_stats_30d',
    'duke_global_stats',
    'duke_input_stat_profiles',
    'duke_recent_stats',
    'duke_trend_stats',
    'global_input_stat_profiles',
    'global_game_margin_stats',
    'global_shape_monthly'
  ] loop
    execute format('drop policy if exists %I on public.%I', closed_table || '_accounts_only', closed_table);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated
         using (not (select public.is_anonymous_caller()))
         with check (not (select public.is_anonymous_caller()))',
      closed_table || '_accounts_only', closed_table
    );
  end loop;

  -- Hosting needs an account. Everything else on game_sessions stays with
  -- the member policies from 20261226103916; this only narrows inserts.
  drop policy if exists game_sessions_insert_accounts_only on public.game_sessions;
  execute format(
    'create policy %I on public.%I as restrictive for insert to authenticated
       with check (not (select public.is_anonymous_caller()))',
    'game_sessions_insert_accounts_only', 'game_sessions'
  );
end;
$$;

-- ---------- 3. Tables they share with registered players ----------

-- One seat, their own, never a guest seat: a guest id on their row would
-- put their score in that guest's history.
drop policy if exists session_scores_anonymous_own_seat_insert on public.session_scores;
create policy session_scores_anonymous_own_seat_insert on public.session_scores
as restrictive for insert to authenticated
with check (
  not (select public.is_anonymous_caller())
  or (
    owner_user_id = (select auth.uid())
    and scored_by_user_id = (select auth.uid())
    and guest_profile_id is null
    and guest_entry_id is null
  )
);

drop policy if exists session_scores_anonymous_own_seat_update on public.session_scores;
create policy session_scores_anonymous_own_seat_update on public.session_scores
as restrictive for update to authenticated
using (
  not (select public.is_anonymous_caller())
  or owner_user_id = (select auth.uid())
)
with check (
  not (select public.is_anonymous_caller())
  or (
    owner_user_id = (select auth.uid())
    and scored_by_user_id = (select auth.uid())
    and guest_profile_id is null
    and guest_entry_id is null
  )
);

-- ---------- 4. Their profile: a clean name, no Player ID, no deleting ----------

-- Deleting the profile on its own would leave an ownerless, unsaved seat that
-- nobody can remove, and the host could never finish that game. The
-- delete-account edge function (service role) still removes everything.
create or replace function public.profiles_guard_anonymous()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_anonymous_caller() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Leave the table instead, or delete all your data from your profile.'
      using errcode = '42501';
  end if;

  if nullif(btrim(coalesce(new.public_player_id, '')), '') is not null
    and (tg_op = 'INSERT' or new.public_player_id is distinct from old.public_player_id)
  then
    raise exception 'Create an account to choose a Player ID.'
      using errcode = '42501';
  end if;

  new.display_name := coalesce(private.clean_display_name(new.display_name), 'Player');
  return new;
end;
$$;

revoke all on function public.profiles_guard_anonymous() from public, anon, authenticated;

drop trigger if exists profiles_guard_anonymous on public.profiles;
create trigger profiles_guard_anonymous
  before insert or update or delete on public.profiles
  for each row
  execute function public.profiles_guard_anonymous();

-- ---------- 5. Functions that need an account ----------

-- These functions keep their installed bodies; each gains one check right
-- after its "not authenticated" check. The one-argument claim_guest_profile
-- calls the two-argument one, so it is covered.
do $migration$
declare
  target record;
  definition text;
  auth_check constant text := $pattern$(raise exception '(User not|Not) authenticated';[[:space:]]+end if;)$pattern$;
begin
  for target in
    select *
    from (values
      ('public.search_addable_profiles(text,uuid)'::regprocedure, 'Create an account to look up other players.'),
      ('public.add_player_to_session_verified(uuid,uuid,text)'::regprocedure, 'Create an account to add players.'),
      ('public.claim_guest_profile(text,text)'::regprocedure, 'Create an account to claim a guest.'),
      ('public.issue_guest_claim_code(uuid)'::regprocedure, 'Create an account to make claim codes.')
    ) as listed(routine, message)
  loop
    definition := pg_get_functiondef(target.routine);
    if regexp_count(definition, auth_check) <> 1 then
      raise exception 'Could not locate the sign-in check in %', target.routine;
    end if;

    execute regexp_replace(
      definition,
      auth_check,
      format(
        E'\\1\n\n  if public.is_anonymous_caller() then\n    raise exception %L using errcode = ''42501'';\n  end if;',
        target.message
      )
    );
  end loop;

  -- Search results leave out anonymous players: their names belong to one
  -- table, and they cannot be invited.
  definition := pg_get_functiondef('public.search_addable_profiles(text,uuid)'::regprocedure);
  if regexp_count(definition, 'and p\.id <> v_user_id') <> 1 then
    raise exception 'Could not locate the player filter in search_addable_profiles';
  end if;
  execute replace(
    definition,
    'and p.id <> v_user_id',
    E'and p.id <> v_user_id\n    and not private.is_anonymous_account(p.id)'
  );

  -- ---------- 6. Password guesses ----------
  --
  -- Five wrong passwords an hour per caller, ten a day per target account,
  -- whoever is guessing. A wrong password now returns null instead of
  -- raising: an exception would roll the count back. Released builds treat an
  -- empty result as a failure ("Add player returned no payload").
  definition := pg_get_functiondef('public.add_player_to_session_verified(uuid,uuid,text)'::regprocedure);
  if regexp_count(definition, 'select au\.encrypted_password') <> 1
    or regexp_count(
      definition,
      $pattern$extensions\.crypt\(p_target_password, v_target_encrypted_password\)[[:space:]]+then[[:space:]]+raise exception '%', v_not_added_message;$pattern$
    ) <> 1
  then
    raise exception 'Could not locate the password check in add_player_to_session_verified';
  end if;

  definition := replace(
    definition,
    'select au.encrypted_password',
    $body$if private.attempts_used_up('add-player-password:caller', v_caller::text, 5, interval '1 hour')
    or private.attempts_used_up('add-player-password:target', p_target_user_id::text, 10, interval '1 day')
  then
    raise exception 'Too many wrong passwords. Share the join code with this player instead.'
      using errcode = 'VSLIM';
  end if;

  select au.encrypted_password$body$
  );

  execute regexp_replace(
    definition,
    $pattern$(extensions\.crypt\(p_target_password, v_target_encrypted_password\)[[:space:]]+then[[:space:]]+)raise exception '%', v_not_added_message;$pattern$,
    $body$\1perform private.log_attempt('add-player-password:caller', v_caller::text);
    perform private.log_attempt('add-player-password:target', p_target_user_id::text);
    return null;$body$
  );
end;
$migration$;

-- ---------- 7. Leaderboards do not name anonymous players ----------

-- Runs right after the base rebuild. Duke totals keep every game; only the
-- per-player rows and the "most wins" / "best average" names change, to the
-- best registered player or guest (the same order the base rebuild uses).
create or replace function private.hide_anonymous_players_from_analytics()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_keys text[];
begin
  select coalesce(array_agg('user:' || u.id::text), '{}'::text[])
  into v_keys
  from auth.users u
  where coalesce(u.is_anonymous, false)
    and exists (
      select 1 from public.player_global_stats s
      where s.player_key = 'user:' || u.id::text
    );

  if cardinality(v_keys) = 0 then
    return;
  end if;

  delete from public.player_global_stats where player_key = any (v_keys);
  delete from public.player_global_stats_30d where player_key = any (v_keys);
  delete from public.player_duke_stats where player_key = any (v_keys);
  delete from public.player_duke_stats_30d where player_key = any (v_keys);

  update public.duke_global_stats d
  set
    most_wins_player_type = w.player_type,
    most_wins_player_key = split_part(w.player_key, ':', 2),
    most_wins_player_name = w.player_name,
    wins_with_duke = w.wins
  from public.duke_global_stats old_row
  left join lateral (
    select s.player_type, s.player_key, s.player_name, s.wins
    from public.player_duke_stats s
    where s.duke_slug = old_row.duke_slug
    order by s.wins desc, s.player_name, s.player_key
    limit 1
  ) w on true
  where d.duke_slug = old_row.duke_slug
    and 'user:' || d.most_wins_player_key = any (v_keys);

  update public.duke_global_stats d
  set
    best_avg_player_type = a.player_type,
    best_avg_player_key = split_part(a.player_key, ':', 2),
    best_avg_player_name = a.player_name,
    avg_with_duke = a.avg_score
  from public.duke_global_stats old_row
  left join lateral (
    select s.player_type, s.player_key, s.player_name, s.avg_score
    from public.player_duke_stats s
    where s.duke_slug = old_row.duke_slug
    order by s.avg_score desc, s.player_name, s.player_key
    limit 1
  ) a on true
  where d.duke_slug = old_row.duke_slug
    and 'user:' || d.best_avg_player_key = any (v_keys);
end;
$$;

revoke all on function private.hide_anonymous_players_from_analytics() from public, anon, authenticated;

do $migration$
declare
  definition text := pg_get_functiondef('private.rebuild_public_analytics()'::regprocedure);
  base_call constant text := 'perform private.rebuild_public_analytics_base();';
begin
  if (length(definition) - length(replace(definition, base_call, ''))) <> length(base_call) then
    raise exception 'Could not locate the base rebuild in rebuild_public_analytics';
  end if;
  execute replace(
    definition,
    base_call,
    base_call || E'\n  perform private.hide_anonymous_players_from_analytics();'
  );
end;
$migration$;

-- Every update of a profile's name used to rebuild all analytics, even for
-- someone who never finished a game. Joining now writes a name each time, and
-- anyone could rename themselves in a loop to keep the database busy. Rebuild
-- only when the name shown in the analytics changes.
create or replace function private.refresh_public_analytics_after_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from previous_rows pr
    join updated_rows ur on ur.id = pr.id
    where (
        ur.display_name is distinct from pr.display_name
        or ur.public_player_id is distinct from pr.public_player_id
      )
      and not private.is_anonymous_account(ur.id)
      and exists (
        select 1
        from public.session_scores ss
        where ss.owner_user_id = ur.id
          and coalesce(ss.game_locked, false)
          and coalesce(ss.included_in_stats, false)
      )
  ) then
    perform private.rebuild_public_analytics();
  end if;

  return null;
end;
$$;

drop trigger if exists refresh_public_analytics_on_profiles_update on public.profiles;
create trigger refresh_public_analytics_on_profiles_update
  after update on public.profiles
  referencing old table as previous_rows new table as updated_rows
  for each statement
  execute function private.refresh_public_analytics_after_profile_update();
