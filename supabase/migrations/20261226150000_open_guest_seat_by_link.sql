-- A guest's own join link: whoever opens it scores that guest's seat.
--
-- The host adds a guest profile to a table as before, which makes a score row
-- with guest_profile_id, guest_entry_id and the host as owner. The guest's QR
-- code is the table link plus that guest_entry_id. Opening it calls
-- open_guest_seat, which makes the caller the row's editor
-- (scored_by_user_id). The row, its guest profile and its owner stay as they
-- are, so the score counts for the guest and no second seat is taken.
--
--   * It works with and without an account. An anonymous user may now write a
--     guest seat, but only one opened this way.
--   * The editor of someone else's guest seat can change its score, not whose
--     seat it is: owner, guest, name and editor stay fixed.
--   * Opening the link again, on this phone or another, moves the editing
--     there. The host, and whoever added the guest, can always edit.
--   * Wrong links count toward the same limit as wrong join codes.

create or replace function public.open_guest_seat(
  p_join_code text,
  p_guest_entry_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_join_code text := upper(regexp_replace(coalesce(p_join_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_address text := private.request_address_key();
  v_session public.game_sessions%rowtype;
  v_seat public.session_scores%rowtype;
  v_name text;
begin
  if v_user_id is null then
    raise exception 'User not authenticated';
  end if;

  if length(v_join_code) <> 6 then
    raise exception 'Enter the 6-character join code.';
  end if;

  if private.attempts_used_up('join-code:user', v_user_id::text, 10, interval '10 minutes')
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

  if found then
    -- The lock finish_game takes, so a seat is not handed over mid-finish.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('valeria-score:seat-finalization:' || v_session.id::text, 0)
    );

    select ss.* into v_seat
    from public.session_scores ss
    where ss.session_id = v_session.id
      and ss.guest_entry_id = p_guest_entry_id
      and ss.owner_user_id is not null
    for update;
  end if;

  if v_seat.id is null then
    -- Returning, not raising, keeps the attempt.
    perform private.log_attempt('join-code:user', v_user_id::text);
    perform private.log_attempt('join-code:address', v_address);
    return null;
  end if;

  select coalesce(
    nullif(btrim(v_seat.player_name), ''),
    nullif(btrim(gp.display_name), ''),
    nullif(btrim(gp.public_player_id), ''),
    'Guest Player'
  )
  into v_name
  from (select 1) as one
  left join public.guest_profiles gp on gp.id = v_seat.guest_profile_id;

  if v_user_id is distinct from v_seat.owner_user_id
    and v_user_id is distinct from v_seat.scored_by_user_id
  then
    if coalesce(v_seat.game_locked, false) then
      raise exception 'This game is finished, so nobody else can join it.'
        using errcode = 'VSFIN';
    end if;

    insert into public.profiles (id, display_name)
    values (v_user_id, v_name)
    on conflict (id) do nothing;

    update public.session_scores ss
    set scored_by_user_id = v_user_id
    where ss.id = v_seat.id;
  end if;

  return jsonb_build_object(
    'id', v_session.id,
    'join_code', v_session.join_code,
    'created_by', v_session.created_by,
    'joined', false,
    'has_own_seat', exists (
      select 1 from public.session_players sp
      where sp.session_id = v_session.id and sp.user_id = v_user_id
    ),
    'guest', jsonb_build_object(
      'entry_id', v_seat.guest_entry_id,
      'profile_id', v_seat.guest_profile_id,
      'name', v_name
    )
  );
end;
$$;

revoke all on function public.open_guest_seat(text, uuid) from public, anon;
grant execute on function public.open_guest_seat(text, uuid) to authenticated, service_role;

-- ---------- Whoever added the guest keeps their rights ----------

drop policy if exists session_scores_update_guest_owner on public.session_scores;
create policy session_scores_update_guest_owner on public.session_scores
for update to authenticated
using (owner_user_id = (select auth.uid()) and guest_entry_id is not null)
with check (owner_user_id = (select auth.uid()) and guest_entry_id is not null);

drop policy if exists session_scores_delete_guest_owner on public.session_scores;
create policy session_scores_delete_guest_owner on public.session_scores
for delete to authenticated
using (
  owner_user_id = (select auth.uid())
  and guest_entry_id is not null
  and not coalesce(game_locked, false)
);

-- ---------- Anonymous users: their own seat, or a guest seat they opened ----------

drop policy if exists session_scores_anonymous_own_seat_update on public.session_scores;
create policy session_scores_anonymous_own_seat_update on public.session_scores
as restrictive for update to authenticated
using (
  not (select public.is_anonymous_caller())
  or owner_user_id = (select auth.uid())
  or (scored_by_user_id = (select auth.uid()) and guest_entry_id is not null)
)
with check (
  not (select public.is_anonymous_caller())
  or (
    scored_by_user_id = (select auth.uid())
    and (
      (
        owner_user_id = (select auth.uid())
        and guest_profile_id is null
        and guest_entry_id is null
      )
      -- The trigger below keeps this from being anything but a seat that was
      -- a guest's already.
      or (owner_user_id is distinct from (select auth.uid()) and guest_entry_id is not null)
    )
  )
);

-- The person who opened a guest's link does not get to remove the guest.
create or replace function public.session_scores_guard_guest_editor()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;

  -- Rows that belong to the caller keep their existing rules, except that an
  -- anonymous player can never turn their own seat into a guest's.
  if not public.is_anonymous_caller()
    and (
      old.guest_entry_id is null
      or old.owner_user_id is not distinct from v_user_id
      or old.scored_by_user_id is distinct from v_user_id
    )
  then
    return coalesce(new, old);
  end if;

  if tg_op = 'DELETE' then
    if old.guest_entry_id is not null
      and not exists (
        select 1 from public.game_sessions gs
        where gs.id = old.session_id and gs.created_by = v_user_id
      )
    then
      raise exception 'Only the host can remove this guest.' using errcode = '42501';
    end if;
    return old;
  end if;

  if new.owner_user_id is distinct from old.owner_user_id
    or new.scored_by_user_id is distinct from old.scored_by_user_id
    or new.guest_profile_id is distinct from old.guest_profile_id
    or new.guest_entry_id is distinct from old.guest_entry_id
  then
    raise exception 'A score cannot be reassigned to another player.'
      using errcode = '42501';
  end if;

  if old.guest_entry_id is not null then
    new.player_name := old.player_name;
  end if;

  return new;
end;
$$;

revoke all on function public.session_scores_guard_guest_editor() from public, anon;
grant execute on function public.session_scores_guard_guest_editor() to authenticated, service_role;

drop trigger if exists session_scores_guard_guest_editor on public.session_scores;
create trigger session_scores_guard_guest_editor
  before update or delete on public.session_scores
  for each row
  execute function public.session_scores_guard_guest_editor();
