-- Claiming a guest profile now needs proof from the guest's host.
--
-- claim_guest_profile moves a guest's game history onto the caller's account
-- and deletes the guest. It found the guest by Player ID alone, and Player IDs
-- are shown to every signed-in account, so knowing one was enough to take
-- that guest's history. The function's intent is that the person who played
-- as the guest gets their stats; the host who created the guest is the one
-- who knows who that is.
--
--   * issue_guest_claim_code(guest_profile_id): the guest's owner gets a
--     one-time 8-character code, valid for 7 days. Only a bcrypt hash is
--     stored, in private.guest_claim_codes (not reachable through the API).
--     Issuing again replaces the previous code.
--   * claim_guest_profile(public_player_id, claim_code): claims when the code
--     matches, or without a code when the guest is already linked to the
--     caller (linked_user_id). The other safety checks from 20260811180747
--     are unchanged.
--   * claim_guest_profile(public_player_id): kept for app builds that do not
--     send a code yet. It runs the same checks with no code, so only guests
--     already linked to the caller can be claimed through it.
--   * The never-dropped claim_guest_profile(display_name, public_player_id)
--     overload from 20260427234500 is removed; its (text, text) signature is
--     reused by the new two-argument function.

create table if not exists private.guest_claim_codes (
  guest_profile_id uuid primary key
    references public.guest_profiles(id) on delete cascade,
  code_hash text not null,
  issued_by uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

revoke all on table private.guest_claim_codes from public, anon, authenticated;

create or replace function public.issue_guest_claim_code(p_guest_profile_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_guest_owner uuid;
  v_guest_linked_user uuid;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_random bytea;
  v_code text := '';
  v_expires_at timestamptz := now() + interval '7 days';
  v_index integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'User not authenticated';
  end if;

  select gp.owner_user_id, gp.linked_user_id
  into v_guest_owner, v_guest_linked_user
  from public.guest_profiles gp
  where gp.id = p_guest_profile_id;

  if not found or v_guest_owner is distinct from v_user_id then
    raise exception 'Only the player who created this guest can make a claim code for it.';
  end if;

  if v_guest_linked_user is not null then
    raise exception 'This guest is already linked to an account.';
  end if;

  -- 32 symbols, so each random byte maps to one symbol without bias.
  v_random := extensions.gen_random_bytes(8);
  for v_index in 0..7 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_random, v_index) % 32) + 1, 1);
  end loop;

  insert into private.guest_claim_codes (guest_profile_id, code_hash, issued_by, expires_at)
  values (
    p_guest_profile_id,
    extensions.crypt(v_code, extensions.gen_salt('bf', 8)),
    v_user_id,
    v_expires_at
  )
  on conflict (guest_profile_id) do update
  set
    code_hash = excluded.code_hash,
    issued_by = excluded.issued_by,
    expires_at = excluded.expires_at,
    created_at = now();

  return jsonb_build_object(
    'code', v_code,
    'expires_at', v_expires_at
  );
end;
$$;

revoke all on function public.issue_guest_claim_code(uuid) from public, anon;
grant execute on function public.issue_guest_claim_code(uuid) to authenticated, service_role;

drop function if exists public.claim_guest_profile(text, text);

create function public.claim_guest_profile(
  p_public_player_id text,
  p_claim_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_guest record;
  v_match_count integer := 0;
  v_scores_moved integer := 0;
  v_normalized_public_player_id text;
  v_normalized_claim_code text;
  v_code_hash text;
  v_code_expires_at timestamptz;
  v_existing_profile_player_id text;
  v_existing_profile_display_name text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_public_player_id is null or btrim(p_public_player_id) = '' then
    raise exception 'Guest player ID is required';
  end if;

  v_normalized_public_player_id := upper(
    left(
      regexp_replace(btrim(p_public_player_id), '[^A-Za-z0-9_-]', '', 'g'),
      20
    )
  );

  if v_normalized_public_player_id = '' then
    raise exception 'Guest player ID is required';
  end if;

  v_normalized_claim_code := upper(
    regexp_replace(coalesce(p_claim_code, ''), '[^A-Za-z0-9]', '', 'g')
  );

  select count(*)::int
  into v_match_count
  from public.guest_profiles
  where upper(btrim(public_player_id)) = v_normalized_public_player_id
    and (
      linked_user_id is null
      or linked_user_id = v_user_id
    );

  if v_match_count > 1 then
    raise exception 'That Player ID matches more than one guest. Ask the host to remove the duplicate before claiming it.';
  end if;

  select *
  into v_guest
  from public.guest_profiles
  where upper(btrim(public_player_id)) = v_normalized_public_player_id
    and (
      linked_user_id is null
      or linked_user_id = v_user_id
    )
  order by (linked_user_id = v_user_id) desc nulls last, id
  limit 1;

  if v_guest.id is null then
    raise exception 'No unclaimed guest matches that Player ID';
  end if;

  if v_guest.linked_user_id is distinct from v_user_id then
    if v_normalized_claim_code = '' then
      raise exception 'Ask the guest''s host for a claim code. They can make one from Manage Data.';
    end if;

    select gcc.code_hash, gcc.expires_at
    into v_code_hash, v_code_expires_at
    from private.guest_claim_codes gcc
    where gcc.guest_profile_id = v_guest.id;

    if v_code_hash is null
      or v_code_expires_at < now()
      or v_code_hash <> extensions.crypt(v_normalized_claim_code, v_code_hash)
    then
      raise exception 'That claim code does not match this guest, or it has expired. Ask the host for a new one.';
    end if;
  end if;

  if exists (
    select 1
    from public.session_scores guest_row
    join public.session_scores own_row
      on own_row.session_id = guest_row.session_id
     and own_row.owner_user_id = v_user_id
     and own_row.id <> guest_row.id
    where guest_row.guest_profile_id = v_guest.id
  ) then
    raise exception 'That guest already shares a game with your account. Ask the host to remove the duplicate seat before claiming it.';
  end if;

  select profiles.public_player_id, profiles.display_name
  into v_existing_profile_player_id, v_existing_profile_display_name
  from public.profiles
  where profiles.id = v_user_id;

  update public.session_scores
  set
    owner_user_id = v_user_id,
    scored_by_user_id = v_user_id,
    guest_profile_id = null,
    guest_entry_id = null
  where guest_profile_id = v_guest.id;
  get diagnostics v_scores_moved = row_count;

  update public.profiles
  set
    public_player_id = case
      when v_existing_profile_player_id is null or btrim(v_existing_profile_player_id) = ''
        then v_guest.public_player_id
      else v_existing_profile_player_id
    end,
    display_name = case
      when v_existing_profile_display_name is null or btrim(v_existing_profile_display_name) = ''
        then v_guest.display_name
      else v_existing_profile_display_name
    end,
    updated_at = now()
  where profiles.id = v_user_id;

  -- The claim code row goes with the guest (on delete cascade).
  delete from public.guest_profiles where id = v_guest.id;

  return jsonb_build_object(
    'guest_id', v_guest.id,
    'guest_display_name', v_guest.display_name,
    'guest_public_player_id', v_guest.public_player_id,
    'scores_transferred', v_scores_moved
  );
end;
$$;

revoke all on function public.claim_guest_profile(text, text) from public, anon;
grant execute on function public.claim_guest_profile(text, text) to authenticated, service_role;

create or replace function public.claim_guest_profile(
  p_public_player_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.claim_guest_profile(p_public_player_id, null::text);
end;
$$;

revoke all on function public.claim_guest_profile(text) from public, anon;
grant execute on function public.claim_guest_profile(text) to authenticated, service_role;
