-- Private turn-by-turn records of games played on play.valeria-ck.org.
--
-- The game server adds one row per accepted action: who did it, on which
-- turn, which card, what it cost, and what it changed for every player at the
-- table, along with the Citizens and expansions in play. Totals are views over
-- those rows, so they always agree with the turns.
--
-- These records are for later statistics and hold things players must not see,
-- such as an opponent's Duke. The tables sit outside the schemas the web API
-- exposes, with row level security on, no policies, and nothing granted to
-- anon or authenticated. Only the dashboard, and server code holding the
-- service role, can read them. That is stricter than the shared statistics
-- tables in public, which any registered account may read.
--
-- Writing goes through public.record_play_tracking. It needs a key that the
-- game server derives from its own secret. Only the key's SHA-256 is stored
-- here, in play_tracking.ingest_keys, and it is registered outside this public
-- repository. With no key registered, nothing can be written.

create schema play_tracking;
comment on schema play_tracking is
  'Private play-by-play records from play.valeria-ck.org. Never expose this schema through the API.';

create table play_tracking.ingest_keys (
  key_hash bytea primary key check (octet_length(key_hash) = 32),
  label text not null,
  created_at timestamptz not null default now(),
  retired_at timestamptz
);

create table play_tracking.games (
  id uuid primary key,
  table_id uuid not null,
  mode text not null,
  chapter integer,
  engine text,
  source text not null check (source in ('live', 'backfill')),
  complete boolean not null,
  missing text,
  started_at timestamptz,
  finished_at timestamptz,
  player_count integer not null,
  first_seat integer,
  expansions text[] not null default '{}',
  citizens text[] not null default '{}',
  layout jsonb not null default '{}',
  settings jsonb not null default '{}',
  rounds integer,
  turns integer,
  round_scores jsonb,
  recorded_at timestamptz not null default now()
);
create index games_table_id_idx on play_tracking.games (table_id);

create table play_tracking.players (
  game_id uuid not null references play_tracking.games (id) on delete cascade,
  seat integer not null,
  name text,
  player_key text,
  duke text,
  placement integer,
  is_winner boolean,
  score_total integer,
  score_monsters integer,
  score_domains integer,
  score_board integer,
  score_duke integer,
  score_inputs jsonb,
  start_board jsonb,
  final_board jsonb,
  primary key (game_id, seat)
);
create index players_player_key_idx on play_tracking.players (player_key);

create table play_tracking.actions (
  game_id uuid not null references play_tracking.games (id) on delete cascade,
  seq bigint not null,
  source text not null check (source in ('live', 'notice', 'log')),
  acted_at timestamptz,
  seat integer,
  turn integer,
  round integer,
  phase text,
  active_seat integer,
  action text not null,
  label text,
  card text,
  stack integer,
  target_seat integer,
  cost jsonb not null default '{}',
  details jsonb not null default '{}',
  hidden boolean not null default false,
  dice integer[] not null default '{}',
  harvest jsonb not null default '[]',
  log_lines text[] not null default '{}',
  primary key (game_id, seq)
);

create table play_tracking.effects (
  game_id uuid not null,
  seq bigint not null,
  seat integer not null,
  gold_gained integer,
  gold_lost integer,
  strength_gained integer,
  strength_lost integer,
  magic_gained integer,
  magic_lost integer,
  vp_gained integer,
  vp_lost integer,
  citizens_gained text[] not null default '{}',
  citizens_lost text[] not null default '{}',
  monsters_gained text[] not null default '{}',
  monsters_lost text[] not null default '{}',
  domains_gained text[] not null default '{}',
  domains_lost text[] not null default '{}',
  other jsonb not null default '{}',
  primary key (game_id, seq, seat),
  foreign key (game_id, seq) references play_tracking.actions (game_id, seq) on delete cascade
);

comment on column play_tracking.games.complete is
  'True when every action from the first deal onwards was recorded as it happened. Otherwise missing says what is absent.';
comment on column play_tracking.games.source is
  'live: recorded as it was played. backfill: play began before tracking did, so earlier turns come from whatever had been saved.';
comment on column play_tracking.games.expansions is
  'Expansions in play. Empty means only the base game, or an old game that did not save them.';
comment on column play_tracking.games.citizens is
  'Citizens in the market for this game. Every stack, with its copies, is in layout.';
comment on column play_tracking.players.player_key is
  'The game server''s own pseudonym for an account, the same in every game. It is not a Supabase user ID.';
comment on column play_tracking.actions.seq is
  'The table''s revision after the action, so it only ever increases. Lines recovered from an old game log are numbered below zero.';
comment on column play_tracking.actions.source is
  'live: the action itself. notice: rebuilt from a saved opponent notice. log: rebuilt from a saved game log line.';
comment on column play_tracking.actions.turn is
  'Null for campaign decisions made away from the board. The totals count those as turn 0.';
comment on column play_tracking.actions.hidden is
  'The other players were not told about this action, for example a Duke choice.';
comment on table play_tracking.effects is
  'What one action changed for one player, including automatic effects and prices paid. An amount that an old game never saved is null, not 0.';

-- Every player's gains, losses and actions on every turn, their own or not.
create view play_tracking.turn_totals with (security_invoker = true) as
with turns as (
  select game_id, coalesce(turn, 0) as turn, max(round) as round, max(active_seat) as active_seat
  from play_tracking.actions
  group by 1, 2
), acted as (
  select game_id, coalesce(turn, 0) as turn, seat,
    count(*) as actions,
    count(*) filter (where action = 'recruit') as recruits,
    count(*) filter (where action = 'slay') as slays,
    count(*) filter (where action = 'build') as builds
  from play_tracking.actions
  where source <> 'log' or action in ('roll', 'recruit', 'slay', 'build', 'gain', 'duke')
  group by 1, 2, 3
), changed as (
  select e.game_id, coalesce(a.turn, 0) as turn, e.seat,
    sum(e.gold_gained) as gold_gained, sum(e.gold_lost) as gold_lost,
    sum(e.strength_gained) as strength_gained, sum(e.strength_lost) as strength_lost,
    sum(e.magic_gained) as magic_gained, sum(e.magic_lost) as magic_lost,
    sum(e.vp_gained) as vp_gained, sum(e.vp_lost) as vp_lost
  from play_tracking.effects e
  join play_tracking.actions a using (game_id, seq)
  group by 1, 2, 3
), moved as (
  select e.game_id, coalesce(a.turn, 0) as turn, e.seat,
    array_agg(c.card order by e.seq, c.place) filter (where c.pile = 'citizens' and c.gained) as citizens_gained,
    array_agg(c.card order by e.seq, c.place) filter (where c.pile = 'monsters' and c.gained) as monsters_gained,
    array_agg(c.card order by e.seq, c.place) filter (where c.pile = 'domains' and c.gained) as domains_gained,
    array_agg(c.card order by e.seq, c.place) filter (where not c.gained) as cards_lost
  from play_tracking.effects e
  join play_tracking.actions a using (game_id, seq)
  cross join lateral (
    select 'citizens' as pile, true as gained, x.card, x.place from unnest(e.citizens_gained) with ordinality as x (card, place)
    union all select 'monsters', true, x.card, x.place from unnest(e.monsters_gained) with ordinality as x (card, place)
    union all select 'domains', true, x.card, x.place from unnest(e.domains_gained) with ordinality as x (card, place)
    union all select 'citizens', false, x.card, x.place from unnest(e.citizens_lost) with ordinality as x (card, place)
    union all select 'monsters', false, x.card, x.place from unnest(e.monsters_lost) with ordinality as x (card, place)
    union all select 'domains', false, x.card, x.place from unnest(e.domains_lost) with ordinality as x (card, place)
  ) c
  group by 1, 2, 3
)
select t.game_id, t.turn, t.round, t.active_seat, p.seat, g.complete,
  coalesce(acted.actions, 0) as actions,
  coalesce(acted.recruits, 0) as recruits,
  coalesce(acted.slays, 0) as slays,
  coalesce(acted.builds, 0) as builds,
  -- Nothing recorded means no change only when the whole game was recorded.
  coalesce(changed.gold_gained, known.zero) as gold_gained,
  coalesce(changed.gold_lost, known.zero) as gold_lost,
  coalesce(changed.strength_gained, known.zero) as strength_gained,
  coalesce(changed.strength_lost, known.zero) as strength_lost,
  coalesce(changed.magic_gained, known.zero) as magic_gained,
  coalesce(changed.magic_lost, known.zero) as magic_lost,
  coalesce(changed.vp_gained, known.zero) as vp_gained,
  coalesce(changed.vp_lost, known.zero) as vp_lost,
  coalesce(moved.citizens_gained, '{}') as citizens_gained,
  coalesce(moved.monsters_gained, '{}') as monsters_gained,
  coalesce(moved.domains_gained, '{}') as domains_gained,
  coalesce(moved.cards_lost, '{}') as cards_lost
from turns t
join play_tracking.games g on g.id = t.game_id
join play_tracking.players p on p.game_id = t.game_id
cross join lateral (select case when g.complete then 0 end as zero) known
left join acted on acted.game_id = t.game_id and acted.turn = t.turn and acted.seat = p.seat
left join changed on changed.game_id = t.game_id and changed.turn = t.turn and changed.seat = p.seat
left join moved on moved.game_id = t.game_id and moved.turn = t.turn and moved.seat = p.seat;

comment on view play_tracking.turn_totals is
  'One row per game, turn and player. Turn 0 holds campaign decisions. In a game that is not complete, an amount is the part that was saved, or null when nothing was.';

-- The same figures for the whole game, added up from the turns above.
create view play_tracking.game_totals with (security_invoker = true) as
with summed as (
  select game_id, seat,
    count(*) filter (where turn > 0 and active_seat = seat) as turns_taken,
    sum(actions) as actions, sum(recruits) as recruits, sum(slays) as slays, sum(builds) as builds,
    sum(gold_gained) as gold_gained, sum(gold_lost) as gold_lost,
    sum(strength_gained) as strength_gained, sum(strength_lost) as strength_lost,
    sum(magic_gained) as magic_gained, sum(magic_lost) as magic_lost,
    sum(vp_gained) as vp_gained, sum(vp_lost) as vp_lost,
    sum(cardinality(citizens_gained)) as citizens_gained,
    sum(cardinality(monsters_gained)) as monsters_gained,
    sum(cardinality(domains_gained)) as domains_gained,
    sum(cardinality(cards_lost)) as cards_lost
  from play_tracking.turn_totals
  group by 1, 2
)
select g.id as game_id, p.seat, p.name, p.player_key, g.mode, g.chapter, g.source, g.complete, g.missing,
  g.started_at, g.finished_at, g.player_count, g.expansions, g.citizens, g.rounds, g.turns,
  p.duke, p.placement, p.is_winner, p.score_total,
  s.turns_taken, s.actions, s.recruits, s.slays, s.builds,
  s.gold_gained, s.gold_lost, s.strength_gained, s.strength_lost,
  s.magic_gained, s.magic_lost, s.vp_gained, s.vp_lost,
  s.citizens_gained, s.monsters_gained, s.domains_gained, s.cards_lost,
  case when g.complete and p.start_board is not null and p.final_board is not null then
    (p.start_board ->> 'gold')::integer + s.gold_gained - s.gold_lost = (p.final_board ->> 'gold')::integer
    and (p.start_board ->> 'strength')::integer + s.strength_gained - s.strength_lost = (p.final_board ->> 'strength')::integer
    and (p.start_board ->> 'magic')::integer + s.magic_gained - s.magic_lost = (p.final_board ->> 'magic')::integer
    and (p.start_board ->> 'vp')::integer + s.vp_gained - s.vp_lost = (p.final_board ->> 'vp')::integer
  end as adds_up
from play_tracking.games g
join play_tracking.players p on p.game_id = g.id
left join summed s on s.game_id = g.id and s.seat = p.seat;

comment on view play_tracking.game_totals is
  'One row per game and player. adds_up checks a finished, complete game: the dealt board plus every recorded change equals the final board.';

alter table play_tracking.ingest_keys enable row level security;
alter table play_tracking.games enable row level security;
alter table play_tracking.players enable row level security;
alter table play_tracking.actions enable row level security;
alter table play_tracking.effects enable row level security;

revoke all on schema play_tracking from public, anon, authenticated;
revoke all on all tables in schema play_tracking from public, anon, authenticated;
grant usage on schema play_tracking to service_role;
grant select on play_tracking.games, play_tracking.players, play_tracking.actions, play_tracking.effects,
  play_tracking.turn_totals, play_tracking.game_totals to service_role;

-- Adds records in the order given. Sending the same records again changes
-- nothing, so the server can safely repeat a delivery whose reply was lost.
-- It returns only a count and never reads anything back to the caller.
create function public.record_play_tracking(p_key text, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  part jsonb;
  game uuid;
  known integer;
  handled integer := 0;
begin
  if not exists (
    select 1 from play_tracking.ingest_keys k
    where k.key_hash = sha256(convert_to(coalesce(p_key, ''), 'UTF8')) and k.retired_at is null
  ) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 1000 then
    raise exception 'Send a list of at most 1000 records.' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_items) loop
    game := (item ->> 'game')::uuid;

    if item ->> 'kind' = 'game' then
      -- A chapter is sent when it opens and again once its board is dealt.
      insert into play_tracking.games as g (
        id, table_id, mode, chapter, engine, source, complete, missing, started_at,
        player_count, first_seat, expansions, citizens, layout, settings
      ) values (
        game, (item ->> 'table')::uuid, item ->> 'mode', (item ->> 'chapter')::integer, item ->> 'engine',
        item ->> 'source', (item ->> 'complete')::boolean, item ->> 'missing',
        to_timestamp((item ->> 'startedAt')::double precision / 1000),
        (item ->> 'playerCount')::integer, (item ->> 'first')::integer,
        array(select jsonb_array_elements_text(item -> 'expansions')),
        array(select value from jsonb_array_elements_text(item -> 'citizens') where value is not null),
        coalesce(item -> 'layout', '{}'), coalesce(item -> 'settings', '{}')
      )
      on conflict (id) do update set
        complete = g.complete and excluded.complete,
        missing = coalesce(g.missing, excluded.missing),
        started_at = case when g.source = 'live' then least(g.started_at, excluded.started_at) end,
        first_seat = excluded.first_seat,
        expansions = excluded.expansions,
        citizens = excluded.citizens,
        layout = excluded.layout,
        settings = excluded.settings;
      insert into play_tracking.players as p (game_id, seat, name, player_key, start_board)
      select game, (x ->> 'seat')::integer, x ->> 'name', x ->> 'account', nullif(x -> 'start', 'null')
      from jsonb_array_elements(item -> 'players') x
      on conflict (game_id, seat) do update set
        name = excluded.name,
        player_key = excluded.player_key,
        start_board = coalesce(excluded.start_board, p.start_board);

    elsif item ->> 'kind' = 'action' then
      insert into play_tracking.actions (
        game_id, seq, source, acted_at, seat, turn, round, phase, active_seat, action, label, card, stack,
        target_seat, cost, details, hidden, dice, harvest, log_lines
      ) values (
        game, (item ->> 'seq')::bigint, item ->> 'source', to_timestamp((item ->> 'at')::double precision / 1000),
        (item ->> 'seat')::integer, (item ->> 'turn')::integer, (item ->> 'round')::integer, item ->> 'phase',
        (item ->> 'active')::integer, item ->> 'type', item ->> 'label', item ->> 'card', (item ->> 'stack')::integer,
        (item ->> 'target')::integer, coalesce(nullif(item -> 'cost', 'null'), '{}'), coalesce(item -> 'details', '{}'),
        coalesce((item ->> 'hidden')::boolean, false),
        array(select value::integer from jsonb_array_elements_text(item -> 'dice')),
        coalesce(item -> 'harvest', '[]'),
        array(select jsonb_array_elements_text(item -> 'log'))
      )
      on conflict do nothing;
      -- A live record lists every change, so an amount it leaves out is 0.
      known := case when item ->> 'source' = 'live' then 0 end;
      for part in select value from jsonb_array_elements(item -> 'effects') loop
        insert into play_tracking.effects values (
          game, (item ->> 'seq')::bigint, (part ->> 'seat')::integer,
          coalesce((part #>> '{gained,gold}')::integer, known), coalesce((part #>> '{lost,gold}')::integer, known),
          coalesce((part #>> '{gained,strength}')::integer, known), coalesce((part #>> '{lost,strength}')::integer, known),
          coalesce((part #>> '{gained,magic}')::integer, known), coalesce((part #>> '{lost,magic}')::integer, known),
          coalesce((part #>> '{gained,vp}')::integer, known), coalesce((part #>> '{lost,vp}')::integer, known),
          array(select jsonb_array_elements_text(part #> '{gained,citizens}')),
          array(select jsonb_array_elements_text(part #> '{lost,citizens}')),
          array(select jsonb_array_elements_text(part #> '{gained,monsters}')),
          array(select jsonb_array_elements_text(part #> '{lost,monsters}')),
          array(select jsonb_array_elements_text(part #> '{gained,domains}')),
          array(select jsonb_array_elements_text(part #> '{lost,domains}')),
          coalesce(part -> 'other', '{}')
        )
        on conflict do nothing;
      end loop;

    elsif item ->> 'kind' = 'result' then
      update play_tracking.games set
        finished_at = to_timestamp((item ->> 'finishedAt')::double precision / 1000),
        rounds = (item ->> 'rounds')::integer,
        turns = (item ->> 'turns')::integer,
        round_scores = nullif(item -> 'roundScores', 'null')
      where id = game;
      insert into play_tracking.players as p (
        game_id, seat, duke, placement, is_winner, score_total, score_monsters, score_domains, score_board,
        score_duke, score_inputs, final_board
      )
      select game, (x ->> 'seat')::integer, x ->> 'duke', (x ->> 'placement')::integer, (x ->> 'winner')::boolean,
        (x ->> 'total')::integer, (x ->> 'monsters')::integer, (x ->> 'domains')::integer, (x ->> 'board')::integer,
        (x ->> 'dukePoints')::integer, nullif(x -> 'inputs', 'null'), nullif(x -> 'final', 'null')
      from jsonb_array_elements(item -> 'players') x
      on conflict (game_id, seat) do update set
        duke = excluded.duke, placement = excluded.placement, is_winner = excluded.is_winner,
        score_total = excluded.score_total, score_monsters = excluded.score_monsters,
        score_domains = excluded.score_domains, score_board = excluded.score_board,
        score_duke = excluded.score_duke, score_inputs = excluded.score_inputs, final_board = excluded.final_board;

    elsif item ->> 'kind' = 'gap' then
      update play_tracking.games set complete = false,
        missing = case when strpos(coalesce(missing, ''), item ->> 'missing') > 0 then missing
          else concat_ws(' ', missing, item ->> 'missing') end
      where id = game;

    elsif item ->> 'kind' = 'forget' then
      -- The players erased this game, so its records go too.
      delete from play_tracking.games where id = game or table_id = (item ->> 'table')::uuid;

    else
      raise exception 'Unknown record kind.' using errcode = '22023';
    end if;
    handled := handled + 1;
  end loop;
  return handled;
end;
$$;

comment on function public.record_play_tracking(text, jsonb) is
  'Write-only entry for the play.valeria-ck.org game server. Needs its key. Returns a count and never any data.';

revoke all on function public.record_play_tracking(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_play_tracking(text, jsonb) to anon;
