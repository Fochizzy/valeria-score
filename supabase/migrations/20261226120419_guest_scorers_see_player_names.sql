-- Names at the table for someone who opened a guest's link.
--
-- open_guest_seat makes them the editor of the guest's row without a seat of
-- their own (20261226105154). They could read the table's scores but not its
-- profiles, so Compare called everyone "Player". This lets them read the
-- profiles of the people seated at that table, as a seated player can
-- (profiles_select_shared_session_member). It ends when the row stops being
-- theirs to edit.

drop policy if exists profiles_select_guest_scorer on public.profiles;
create policy profiles_select_guest_scorer on public.profiles
for select to authenticated
using (
  id in (
    select peer.user_id
    from public.session_scores mine
    join public.session_players peer on peer.session_id = mine.session_id
    where mine.scored_by_user_id = (select auth.uid())
      and mine.guest_entry_id is not null
  )
);
