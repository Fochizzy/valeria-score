-- Adding players: search scope and display names.
--
-- 1. search_addable_profiles (20260427260000) checked only that the caller
--    was signed in. It now also requires a seat at the table (a
--    session_players row, or being its creator), the same rule
--    add_player_to_session_verified uses. The query needs at least three
--    characters, and %, _ and \ in it match themselves instead of acting as
--    wildcards. search_path is pinned to ''.
--
-- 2. A display name that is an email address becomes 'Player', both for
--    names already stored and for every later insert or update, whichever
--    path writes the profile (the app, or the auth sign-up trigger).

-- ---------- 1. search_addable_profiles ----------

create or replace function public.search_addable_profiles(
  p_query text,
  p_session_id uuid
)
returns table (
  kind text,
  ref_id uuid,
  display_name text,
  public_player_id text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_query text;
  v_pattern text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_session_id is null
    or not (
      exists (
        select 1
        from public.session_players sp
        where sp.session_id = p_session_id
          and sp.user_id = v_user_id
      )
      or exists (
        select 1
        from public.game_sessions gs
        where gs.id = p_session_id
          and gs.created_by = v_user_id
      )
    )
  then
    raise exception 'Join this game before adding players to it.';
  end if;

  v_query := btrim(coalesce(p_query, ''));
  if char_length(v_query) < 3 then
    return;
  end if;

  v_pattern := '%'
    || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_')
    || '%';

  return query
  select
    'guest'::text as kind,
    gp.id as ref_id,
    gp.display_name,
    gp.public_player_id
  from public.guest_profiles gp
  where (
      gp.display_name ilike v_pattern escape '\'
      or coalesce(gp.public_player_id, '') ilike v_pattern escape '\'
    )
    and not exists (
      select 1 from public.session_scores ss
      where ss.session_id = p_session_id
        and ss.guest_profile_id = gp.id
    )

  union all

  select
    'player'::text as kind,
    p.id as ref_id,
    p.display_name,
    p.public_player_id
  from public.profiles p
  where (
      p.display_name ilike v_pattern escape '\'
      or coalesce(p.public_player_id, '') ilike v_pattern escape '\'
    )
    and p.id <> v_user_id
    and not exists (
      select 1 from public.session_players sp
      where sp.session_id = p_session_id
        and sp.user_id = p.id
    )
    and not exists (
      select 1 from public.session_scores ss
      where ss.session_id = p_session_id
        and ss.owner_user_id = p.id
    )

  order by display_name asc
  limit 12;
end;
$$;

revoke all on function public.search_addable_profiles(text, uuid) from public, anon;
grant execute on function public.search_addable_profiles(text, uuid) to authenticated;

-- ---------- 2. Display names that are email addresses ----------

create or replace function public.profiles_mask_email_display_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if btrim(coalesce(new.display_name, '')) ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    new.display_name := 'Player';
  end if;

  return new;
end;
$$;

revoke all on function public.profiles_mask_email_display_name() from public, anon;
grant execute on function public.profiles_mask_email_display_name() to authenticated, service_role;

drop trigger if exists profiles_mask_email_display_name on public.profiles;
create trigger profiles_mask_email_display_name
  before insert or update of display_name on public.profiles
  for each row
  execute function public.profiles_mask_email_display_name();

update public.profiles
set display_name = 'Player'
where btrim(coalesce(display_name, '')) ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';
