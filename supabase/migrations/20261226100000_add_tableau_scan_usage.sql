-- Limits for photo scoring (the read-tableau edge function). Every photo costs
-- money, and anyone can get an anonymous account, so there are three limits
-- over any 24 hours: per player, per table, and for the whole app. The numbers
-- come from the function's settings.
--
-- Additive: no existing table, policy or function changes, and app versions
-- without photo scoring never touch this. Clients have no access at all.
-- Only counts are kept: no photo and nothing that was read from one.

create table if not exists public.tableau_scan_usage (
  id bigint generated always as identity primary key,
  -- Set to null, not deleted, so that deleting an account or a game does not
  -- hand back the app-wide allowance.
  user_id uuid references auth.users (id) on delete set null,
  session_id uuid references public.game_sessions (id) on delete set null,
  photos smallint not null check (photos between 1 and 20),
  created_at timestamptz not null default now()
);

create index if not exists tableau_scan_usage_created_at_idx
  on public.tableau_scan_usage (created_at);
create index if not exists tableau_scan_usage_user_id_idx
  on public.tableau_scan_usage (user_id);
create index if not exists tableau_scan_usage_session_id_idx
  on public.tableau_scan_usage (session_id);

alter table public.tableau_scan_usage enable row level security;
revoke all on table public.tableau_scan_usage from public, anon, authenticated;

-- Checks the limits and records the photos in one step. Returns
-- {"allowed": bool, "reason": null | "user" | "session" | "app",
--  "retry_after_seconds": int | null}.
create or replace function public.claim_tableau_scan(
  p_user_id uuid,
  p_session_id uuid,
  p_photos integer,
  p_user_limit integer,
  p_session_limit integer,
  p_app_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - interval '24 hours';
  v_user bigint;
  v_session bigint;
  v_app bigint;
  v_reason text;
  v_oldest timestamptz;
begin
  if p_user_id is null or p_session_id is null
    or p_photos is null or p_photos not between 1 and 20
    or p_user_limit is null or p_session_limit is null or p_app_limit is null then
    raise exception 'Invalid scan claim' using errcode = '22023';
  end if;

  -- One claim at a time, so that parallel requests cannot pass a limit
  -- together. Held only for this short transaction.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('public.claim_tableau_scan')::bigint
  );

  delete from public.tableau_scan_usage where created_at < now() - interval '7 days';

  select
    coalesce(sum(photos) filter (where user_id = p_user_id), 0),
    coalesce(sum(photos) filter (where session_id = p_session_id), 0),
    coalesce(sum(photos), 0)
  into v_user, v_session, v_app
  from public.tableau_scan_usage
  where created_at > v_since;

  v_reason := case
    when v_user + p_photos > p_user_limit then 'user'
    when v_session + p_photos > p_session_limit then 'session'
    when v_app + p_photos > p_app_limit then 'app'
  end;

  if v_reason is not null then
    -- When the oldest scan leaves the window there is room for one again.
    select min(created_at) into v_oldest
    from public.tableau_scan_usage
    where created_at > v_since
      and (
        v_reason = 'app'
        or (v_reason = 'user' and user_id = p_user_id)
        or (v_reason = 'session' and session_id = p_session_id)
      );

    return jsonb_build_object(
      'allowed', false,
      'reason', v_reason,
      'retry_after_seconds',
      ceil(extract(epoch from (coalesce(v_oldest, now()) + interval '24 hours' - now())))::integer
    );
  end if;

  insert into public.tableau_scan_usage (user_id, session_id, photos)
  values (p_user_id, p_session_id, p_photos);

  return jsonb_build_object('allowed', true, 'reason', null, 'retry_after_seconds', null);
end;
$$;

revoke all on function public.claim_tableau_scan(uuid, uuid, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_tableau_scan(uuid, uuid, integer, integer, integer, integer)
  to service_role;
