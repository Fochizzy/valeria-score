-- Scope game_sessions and session_players to the people at each table.
--
-- Until now both tables were readable by every signed-in account
-- (`using (true)`), and session_players accepted a self-insert into any
-- session. After this migration:
--
--   game_sessions   SELECT  creator, or can_access_game_session(id)
--                   INSERT  created_by = caller (unchanged)
--                   UPDATE  creator only (unchanged)
--                   DELETE  creator only (unchanged)
--   session_players SELECT  own rows, or can_access_game_session(session_id)
--                   INSERT  the creator seating themselves at their own table;
--                           everyone else joins through join_session_by_code
--                   UPDATE  none (the app never updates these rows)
--                   DELETE  own row (leaving), unchanged
--
-- Apply this only after the app build that joins through
-- join_session_by_code (added in 20261210075142) is out: older builds look the
-- code up with a direct SELECT, which this migration stops returning.
--
-- Every existing policy on the two tables is dropped by catalog lookup rather
-- than by name, because production may hold policies that were never written
-- to this repository; any permissive leftover would OR with the new ones and
-- keep the tables open.

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select pol.schemaname, pol.tablename, pol.policyname
    from pg_policies pol
    where pol.schemaname = 'public'
      and pol.tablename in ('game_sessions', 'session_players')
  loop
    execute format(
      'drop policy %I on %I.%I',
      existing_policy.policyname,
      existing_policy.schemaname,
      existing_policy.tablename
    );
  end loop;
end;
$$;

alter table public.game_sessions enable row level security;
alter table public.session_players enable row level security;

create policy game_sessions_select_member
on public.game_sessions
for select
to authenticated
using (
  created_by = (select auth.uid())
  or public.can_access_game_session(id)
);

create policy game_sessions_insert_creator
on public.game_sessions
for insert
to authenticated
with check (created_by = (select auth.uid()));

create policy game_sessions_update_creator
on public.game_sessions
for update
to authenticated
using (created_by = (select auth.uid()))
with check (created_by = (select auth.uid()));

create policy game_sessions_delete_creator
on public.game_sessions
for delete
to authenticated
using (created_by = (select auth.uid()));

create policy session_players_select_member
on public.session_players
for select
to authenticated
using (
  user_id = (select auth.uid())
  or public.can_access_game_session(session_id)
);

create policy session_players_insert_creator_self
on public.session_players
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.game_sessions gs
    where gs.id = session_players.session_id
      and gs.created_by = (select auth.uid())
  )
);

create policy session_players_delete_self
on public.session_players
for delete
to authenticated
using (user_id = (select auth.uid()));

-- Join codes must stay unique now that the app can no longer see other
-- tables' codes when it checks a new code before inserting. The app retries
-- with a fresh code on a unique violation. If production already enforces
-- this with an index of the same name, `if not exists` keeps it.
do $$
begin
  if exists (
    select 1
    from public.game_sessions gs
    where gs.join_code is not null
    group by gs.join_code
    having count(*) > 1
  ) then
    raise exception 'game_sessions holds duplicate join codes. Give the older sessions new codes, then apply this migration again.';
  end if;
end;
$$;

create unique index if not exists game_sessions_join_code_key
  on public.game_sessions (join_code);
