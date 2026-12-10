-- Deleting a guest profile keeps that guest's seats in finished games.
--
-- Manage Data's "Delete guest" first deletes the guest's seats that the
-- caller entered, then the guest. The delete policy on session_scores
-- (session_scores_delete_scored_by, 20260427250000) did not look at
-- game_locked, so finished games lost the seat: the other players' stored
-- placements kept a gap, and a deleted guest who had won left the game with
-- no winner.
--
--   * session_scores_delete_scored_by now only covers unfinished games, like
--     the host delete policies from 20261210075222. The app's first step then
--     leaves finished seats alone.
--   * A trigger on guest_profiles runs before any guest is deleted, by the
--     app, delete_guest_profile, account deletion or the dashboard. The
--     guest's finished seats are detached: no guest, no owner, no editor,
--     out of stats, keeping the guest's name for the recap. Its seats in
--     unfinished games are removed. These are the same rules account
--     deletion applies to the guests it removes (20261210075548), and they
--     hold whatever session_scores' key on guest_profile_id does on delete.
--
-- A detached seat keeps its guest entry id, so finish and reopen treat it as
-- 20261210130100 describes: never counted, kept ready.
--
-- session_scores has no key on guest_profile_id, so a guest deleted before
-- this change could leave seats in other players' games pointing at a guest
-- that no longer exists, still counted. Finished seats like that are
-- detached here the same way.

drop policy if exists session_scores_delete_scored_by on public.session_scores;

create policy session_scores_delete_scored_by
on public.session_scores
for delete
to authenticated
using (
  scored_by_user_id = (select auth.uid())
  and not coalesce(game_locked, false)
);

create or replace function public.guest_profiles_detach_seats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest_name text;
begin
  v_guest_name := coalesce(
    nullif(btrim(old.display_name), ''),
    nullif(upper(btrim(old.public_player_id)), ''),
    'Guest Player'
  );

  update public.session_scores ss
  set
    guest_profile_id = null,
    owner_user_id = null,
    scored_by_user_id = null,
    included_in_stats = false,
    player_name = coalesce(nullif(btrim(ss.player_name), ''), v_guest_name),
    recap_player_name = coalesce(
      nullif(btrim(ss.recap_player_name), ''),
      nullif(btrim(ss.player_name), ''),
      v_guest_name
    ),
    updated_at = now()
  where ss.guest_profile_id = old.id
    and coalesce(ss.game_locked, false);

  delete from public.session_scores ss
  where ss.guest_profile_id = old.id
    and not coalesce(ss.game_locked, false);

  return old;
end;
$$;

revoke all on function public.guest_profiles_detach_seats() from public, anon, authenticated;

drop trigger if exists guest_profiles_detach_seats on public.guest_profiles;

create trigger guest_profiles_detach_seats
before delete on public.guest_profiles
for each row
execute function public.guest_profiles_detach_seats();

update public.session_scores ss
set
  guest_profile_id = null,
  owner_user_id = null,
  scored_by_user_id = null,
  included_in_stats = false,
  player_name = coalesce(nullif(btrim(ss.player_name), ''), nullif(btrim(ss.recap_player_name), ''), 'Guest Player'),
  recap_player_name = coalesce(
    nullif(btrim(ss.recap_player_name), ''),
    nullif(btrim(ss.player_name), ''),
    'Guest Player'
  ),
  updated_at = now()
where ss.guest_profile_id is not null
  and coalesce(ss.game_locked, false)
  and not exists (
    select 1
    from public.guest_profiles gp
    where gp.id = ss.guest_profile_id
  );
