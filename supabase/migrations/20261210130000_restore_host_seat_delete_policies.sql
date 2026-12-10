-- Host removal of guest and added-player seats.
--
-- On the Compare screen the host can long-press a guest seat or an
-- added-player seat and remove it (removeGuestPlayerFromSession in
-- lib/sessions.ts). That is a direct DELETE on session_scores, so RLS decides
-- whether it goes through.
--
-- 20260422235500 and 20260429091500 created two host delete policies for this
-- flow, but production does not have them: its only delete policy is
-- session_scores_delete_scored_by (the row's editor may delete it). A host
-- could remove a seat they entered themselves, but not one that another
-- player at the table added; the delete matched no rows and the app reported
-- "Unable to remove this guest from the game."
--
-- This migration drops and recreates both policies, so a database built from
-- the repo and production end in the same state. Two conditions are added to
-- what the earlier migrations wrote:
--   * Unlocked rows only. finish_game locks the seats it ranks, so a finished
--     game's seats cannot be removed through these policies until
--     reopen_finished_game unlocks them.
--   * An added-player seat needs an owner. A seat with no owner_user_id
--     belonged to a player who left or deleted their account; the app never
--     offers to remove it.
--
-- session_scores_delete_scored_by is left as it is.
--
-- The creator check compares game_sessions.created_by with =, so a game whose
-- created_by is null gives nobody these rights.

drop policy if exists session_scores_delete_session_creator_guest_scores on public.session_scores;
drop policy if exists session_scores_delete_session_creator_added_player_scores on public.session_scores;

create policy session_scores_delete_session_creator_guest_scores
on public.session_scores
for delete
to authenticated
using (
  guest_entry_id is not null
  and not coalesce(game_locked, false)
  and exists (
    select 1
    from public.game_sessions gs
    where gs.id = session_scores.session_id
      and gs.created_by = (select auth.uid())
  )
);

create policy session_scores_delete_session_creator_added_player_scores
on public.session_scores
for delete
to authenticated
using (
  guest_entry_id is null
  and guest_profile_id is null
  and player_name is not null
  and owner_user_id is not null
  and scored_by_user_id is distinct from owner_user_id
  and not coalesce(game_locked, false)
  and exists (
    select 1
    from public.game_sessions gs
    where gs.id = session_scores.session_id
      and gs.created_by = (select auth.uid())
  )
);
