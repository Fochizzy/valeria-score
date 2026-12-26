-- Campaigns for Two Chairs, the two-player campaign website in two-chairs/.
-- Players sign in with their Valeria Score accounts, and a campaign belongs to
-- the two accounts seated in it.
--
-- One new table. The API roles have no access to it: everything goes through
-- the two_chairs_* functions below, which check who is asking and only touch
-- campaigns that account is seated in. Nothing the app uses is changed.
--
-- When an account is deleted its seat empties and the other player keeps the
-- campaign; when both seats are empty the campaign is deleted.

create table public.two_chairs_campaigns (
  id uuid primary key default gen_random_uuid(),
  elder uuid references auth.users (id) on delete set null,
  younger uuid references auth.users (id) on delete set null,
  code text unique, -- the invite; cleared once both seats are taken
  rev integer not null default 1,
  data json not null, -- json, not jsonb: keeps the order the site wrote
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint two_chairs_two_players check (elder is null or younger is null or elder <> younger)
);

create index two_chairs_campaigns_elder_idx on public.two_chairs_campaigns (elder);
create index two_chairs_campaigns_younger_idx on public.two_chairs_campaigns (younger);

alter table public.two_chairs_campaigns enable row level security;
revoke all on public.two_chairs_campaigns from public, anon, authenticated;

create function private.two_chairs_drop_empty()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.two_chairs_campaigns c where c.id = new.id;
  return null;
end;
$$;

create trigger two_chairs_drop_empty
after update of elder, younger on public.two_chairs_campaigns
for each row
when (new.elder is null and new.younger is null)
execute function private.two_chairs_drop_empty();

-- The signed-in account, or a 401.
create function private.two_chairs_me()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise sqlstate 'PT401' using message = 'Sign in again to carry on.';
  end if;
  return auth.uid();
end;
$$;

create function private.two_chairs_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 14));
$$;

create function private.two_chairs_view(c public.two_chairs_campaigns, p_me uuid)
returns json
language sql
stable
set search_path = ''
as $$
  select json_build_object('id', c.id, 'seat', case when c.elder = p_me then 0 else 1 end, 'code', c.code, 'rev', c.rev, 'data', c.data);
$$;

create function public.two_chairs_list()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.two_chairs_me();
begin
  return json_build_object(
    'name', (select private.two_chairs_name(p.display_name) from public.profiles p where p.id = v_me),
    'campaigns', coalesce((
      select json_agg(json_build_object(
        'id', c.id,
        'seat', case when c.elder = v_me then 0 else 1 end,
        'names', c.data -> 'names',
        'played', json_array_length(c.data -> 'games'),
        'playing', coalesce(json_typeof(c.data -> 'draft'), 'null') = 'object',
        'waiting', c.code is not null
      ) order by c.updated_at desc)
      from public.two_chairs_campaigns c
      where c.elder = v_me or c.younger = v_me
    ), '[]'::json)
  );
end;
$$;

create function public.two_chairs_create(p_seat integer, p_names text[])
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.two_chairs_me();
  v_id uuid := gen_random_uuid();
  v_elder text := private.two_chairs_name(p_names[1]);
  v_younger text := private.two_chairs_name(p_names[2]);
  v_letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(8);
  v_code text := '';
  v_row public.two_chairs_campaigns;
begin
  if p_seat is null or p_seat not in (0, 1) then
    raise sqlstate 'PT400' using message = 'Choose who you are.';
  end if;
  if v_elder <> '' and lower(v_elder) = lower(v_younger) then
    raise sqlstate 'PT400' using message = 'You need two different names.';
  end if;

  perform pg_advisory_xact_lock(hashtext('two_chairs:' || v_me::text));
  if (select count(*) from public.two_chairs_campaigns c where c.elder = v_me or c.younger = v_me) >= 50 then
    raise sqlstate 'PT400' using message = 'You already have 50 campaigns.';
  end if;

  for i in 0..7 loop
    v_code := v_code || substr(v_letters, 1 + get_byte(v_bytes, i) % 31, 1);
  end loop;

  insert into public.two_chairs_campaigns (id, elder, younger, code, data)
  values (
    v_id,
    case when p_seat = 0 then v_me end,
    case when p_seat = 1 then v_me end,
    v_code,
    json_build_object('id', v_id, 'names', json_build_array(v_elder, v_younger), 'sets', '[]'::json, 'games', '[]'::json, 'draft', null, 'prepared', false)
  )
  returning * into v_row;
  return private.two_chairs_view(v_row, v_me);
end;
$$;

-- Null when the caller already has this version.
create function public.two_chairs_open(p_id uuid, p_rev integer default null, p_code text default null)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.two_chairs_me();
  v_row public.two_chairs_campaigns;
begin
  select * into v_row from public.two_chairs_campaigns c
  where c.id = p_id and (c.elder = v_me or c.younger = v_me);
  if not found then
    raise sqlstate 'PT404' using message = 'You’re not in that campaign.';
  end if;
  if p_rev = v_row.rev and p_code is not distinct from v_row.code then
    return null;
  end if;
  return private.two_chairs_view(v_row, v_me);
end;
$$;

-- Saves only on top of the version the caller last saw. Otherwise it changes
-- nothing and returns the newer one, for the site to combine and send again.
create function public.two_chairs_save(p_id uuid, p_rev integer, p_data json)
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.two_chairs_me();
  v_row public.two_chairs_campaigns;
begin
  -- CASE, because AND doesn't promise to check the types before the lengths.
  if p_rev is null or p_data is null or octet_length(p_data::text) > 300000
    or not (case
      when json_typeof(p_data) <> 'object' then false
      when coalesce(json_typeof(p_data -> 'names'), '') <> 'array' or coalesce(json_typeof(p_data -> 'games'), '') <> 'array' then false
      when json_array_length(p_data -> 'names') <> 2 or json_array_length(p_data -> 'games') > 24 then false
      else coalesce(json_typeof(p_data -> 'names' -> 0), '') = 'string' and coalesce(json_typeof(p_data -> 'names' -> 1), '') = 'string'
        and length(p_data -> 'names' ->> 0) <= 14 and length(p_data -> 'names' ->> 1) <= 14
        and p_data ->> 'id' = p_id::text
    end)
  then
    raise sqlstate 'PT400' using message = 'That save didn’t look right.';
  end if;

  update public.two_chairs_campaigns c
  set data = p_data, rev = c.rev + 1, updated_at = now()
  where c.id = p_id and c.rev = p_rev and (c.elder = v_me or c.younger = v_me)
  returning * into v_row;
  if found then
    return json_build_object('rev', v_row.rev);
  end if;

  select * into v_row from public.two_chairs_campaigns c
  where c.id = p_id and (c.elder = v_me or c.younger = v_me);
  if not found then
    raise sqlstate 'PT404' using message = 'You’re not in that campaign.';
  end if;
  return json_build_object('newer', private.two_chairs_view(v_row, v_me));
end;
$$;

create function public.two_chairs_join(p_code text)
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.two_chairs_me();
  v_code text := regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g');
  v_row public.two_chairs_campaigns;
  v_seat integer;
  v_name text;
begin
  if length(v_code) <> 8 then
    raise sqlstate 'PT400' using message = 'Invite codes have eight letters and numbers.';
  end if;

  select * into v_row from public.two_chairs_campaigns c where c.code = v_code for update;
  if not found then
    raise sqlstate 'PT404' using message = 'That invite has been used, or the code is wrong.';
  end if;
  if v_me in (v_row.elder, v_row.younger) then
    return private.two_chairs_view(v_row, v_me);
  end if;

  v_seat := case when v_row.elder is null then 0 else 1 end;
  select private.two_chairs_name(p.display_name) into v_name from public.profiles p where p.id = v_me;
  if coalesce(v_name, '') = '' or lower(v_name) = lower(v_row.data -> 'names' ->> (1 - v_seat)) then
    v_name := v_row.data -> 'names' ->> v_seat;
  end if;

  update public.two_chairs_campaigns c
  set elder = coalesce(c.elder, v_me),
      younger = case when v_seat = 1 then v_me else c.younger end,
      code = null,
      data = jsonb_set(c.data::jsonb, array['names', v_seat::text], to_jsonb(v_name))::json,
      rev = c.rev + 1,
      updated_at = now()
  where c.id = v_row.id
  returning * into v_row;
  return private.two_chairs_view(v_row, v_me);
end;
$$;

revoke all on function private.two_chairs_drop_empty() from public, anon, authenticated;
revoke all on function private.two_chairs_me() from public, anon, authenticated;
revoke all on function private.two_chairs_name(text) from public, anon, authenticated;
revoke all on function private.two_chairs_view(public.two_chairs_campaigns, uuid) from public, anon, authenticated;
revoke all on function public.two_chairs_list() from public, anon, authenticated;
revoke all on function public.two_chairs_create(integer, text[]) from public, anon, authenticated;
revoke all on function public.two_chairs_open(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.two_chairs_save(uuid, integer, json) from public, anon, authenticated;
revoke all on function public.two_chairs_join(text) from public, anon, authenticated;

grant execute on function public.two_chairs_list() to authenticated;
grant execute on function public.two_chairs_create(integer, text[]) to authenticated;
grant execute on function public.two_chairs_open(uuid, integer, text) to authenticated;
grant execute on function public.two_chairs_save(uuid, integer, json) to authenticated;
grant execute on function public.two_chairs_join(text) to authenticated;
