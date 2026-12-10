-- A player with a seat in a game can read the game's other seats.
--
-- session_scores' read policy allowed a row's owner, the game's members and
-- its creator. A player who claims a guest profile after its games finished
-- (claim_guest_profile) becomes the owner of those seats but not a member,
-- so they could read only their own seat: those games looked like 1-player
-- games in their stats filters, head-to-head and Profile, while the server
-- leaderboard counted the whole table.
--
-- The policy now uses can_access_game_session (20261210075142), which the
-- game_sessions and session_players read policies use from 20261210120100:
-- the creator, a member, or anyone who owns or entered a seat in the game.
-- Members, creators and owners keep the access they had.

drop policy if exists session_scores_select_session_members on public.session_scores;

create policy session_scores_select_session_members
on public.session_scores
for select
to authenticated
using (
  owner_user_id = (select auth.uid())
  or public.can_access_game_session(session_id)
);
