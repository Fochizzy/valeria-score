-- Clearing out browser players who never came back.
--
-- Every phone that scans a code makes one anonymous user. This removes the
-- ones who have not been back for 30 days and have no seat in a finished
-- game, with their unfinished seats and old invitations.
--
-- People with a finished seat are kept by default: removing them takes their
-- games out of the duke totals. Pass p_played_days to remove them too, after
-- that many days. Their finished seats then stay in the table's history
-- under the name they played with, with no owner and out of stats.
--
-- Someone who upgraded to a full account is not anonymous any more and is
-- never touched.
--
-- Service role only. With pg_cron on, it is scheduled here for 04:17 UTC
-- every day; otherwise turn on pg_cron (Database > Extensions) and run the
-- same cron.schedule call once, or run the function by hand.

create or replace function public.purge_stale_anonymous_users(
  p_unplayed_days integer default 30,
  p_played_days integer default null,
  p_limit integer default 500
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_ids uuid[];
begin
  if p_unplayed_days is null or p_unplayed_days < 1 or p_played_days < 1 then
    raise exception 'The number of days must be at least 1.';
  end if;

  select coalesce(array_agg(stale.id), '{}'::uuid[])
  into v_user_ids
  from (
    select u.id
    from auth.users u
    cross join lateral (
      -- An open browser refreshes its session about every hour.
      select greatest(
        u.created_at,
        u.last_sign_in_at,
        (select max(s.updated_at) from auth.sessions s where s.user_id = u.id)
      ) as last_seen
    ) activity
    cross join lateral (
      select exists (
        select 1 from public.session_scores ss
        where ss.owner_user_id = u.id and coalesce(ss.game_locked, false)
      ) as has_played
    ) history
    where coalesce(u.is_anonymous, false)
      and case
        when history.has_played then
          p_played_days is not null
          and activity.last_seen < now() - make_interval(days => p_played_days)
        else activity.last_seen < now() - make_interval(days => p_unplayed_days)
      end
    order by u.created_at
    limit greatest(1, coalesce(p_limit, 500))
  ) stale;

  if cardinality(v_user_ids) > 0 then
    update public.session_scores ss
    set
      recap_player_name = coalesce(
        nullif(btrim(ss.recap_player_name), ''),
        nullif(btrim(p.display_name), ''),
        'Player'
      ),
      owner_user_id = null,
      scored_by_user_id = null,
      included_in_stats = false
    from public.profiles p
    where p.id = ss.owner_user_id
      and ss.owner_user_id = any (v_user_ids)
      and coalesce(ss.game_locked, false);

    delete from public.session_scores ss
    where ss.owner_user_id = any (v_user_ids)
      and not coalesce(ss.game_locked, false);

    -- Profiles, seats and sessions go with the auth user.
    delete from auth.users u where u.id = any (v_user_ids);
  end if;

  delete from public.session_invites where created_at < now() - interval '30 days';
  delete from private.attempt_log where created_at < now() - interval '1 day';

  return cardinality(v_user_ids);
end;
$$;

revoke all on function public.purge_stale_anonymous_users(integer, integer, integer) from public, anon, authenticated;
grant execute on function public.purge_stale_anonymous_users(integer, integer, integer) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$
      select cron.schedule(
        'purge-stale-anonymous-users',
        '17 4 * * *',
        'select public.purge_stale_anonymous_users()'
      )
    $cron$;
  end if;
end;
$$;
