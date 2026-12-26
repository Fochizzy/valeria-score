create table if not exists campaigns (
  id text primary key,
  elder text,                    -- Supabase user ids; one seat can wait for its player
  younger text,
  code text unique,              -- the invite, cleared once both seats are taken
  rev integer not null default 1,
  data text not null,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now')),
  check (elder is not null or younger is not null),
  check (elder is null or younger is null or elder <> younger)
);
create index if not exists campaigns_elder on campaigns (elder);
create index if not exists campaigns_younger on campaigns (younger);
