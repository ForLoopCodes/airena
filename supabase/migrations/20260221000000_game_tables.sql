-- Eval Arena: Game Tables Migration
-- Creates all tables needed for match persistence, replays, ratings, and unit memory.

-- ── Matches ──────────────────────────────────────────────────────

create table if not exists matches (
  id text primary key,
  player_a_id uuid not null references auth.users(id),
  player_b_id uuid references auth.users(id),
  status text not null default 'lobby' check (status in ('lobby', 'running', 'finished')),
  winner text check (winner in ('A', 'B', 'draw')),
  win_condition text check (win_condition in ('tower_destroyed', 'timeout_tower_hp', 'timeout_unit_hp', 'draw')),
  match_seed integer not null,
  map_data jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

alter table matches enable row level security;

create policy "Players can view their own matches"
  on matches for select
  using (auth.uid() = player_a_id or auth.uid() = player_b_id);

create policy "Anyone can view finished matches"
  on matches for select
  using (status = 'finished');

create policy "Authenticated users can create matches"
  on matches for insert
  with check (auth.uid() = player_a_id);

create policy "Players can update their own lobby matches"
  on matches for update
  using (auth.uid() in (player_a_id, player_b_id) and status = 'lobby');

-- ── Match Squads ─────────────────────────────────────────────────

create table if not exists match_squads (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references matches(id) on delete cascade,
  player_id uuid not null references auth.users(id),
  team text not null check (team in ('A', 'B')),
  units jsonb not null, -- array of { slotIndex, unitClass, prompt, name, model, temperature, maxTokens }
  created_at timestamptz not null default now(),
  unique(match_id, team)
);

alter table match_squads enable row level security;

create policy "Players can view own squad"
  on match_squads for select
  using (auth.uid() = player_id);

create policy "Squads visible after match finished"
  on match_squads for select
  using (
    exists (
      select 1 from matches m
      where m.id = match_squads.match_id and m.status = 'finished'
    )
  );

create policy "Players can insert own squad"
  on match_squads for insert
  with check (auth.uid() = player_id);

-- ── Match Events (Replay Log) ───────────────────────────────────

create table if not exists match_events (
  id bigint generated always as identity primary key,
  match_id text not null references matches(id) on delete cascade,
  sequence_id integer not null,
  event_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique(match_id, sequence_id)
);

alter table match_events enable row level security;

create policy "Anyone can view events of finished matches"
  on match_events for select
  using (
    exists (
      select 1 from matches m
      where m.id = match_events.match_id and m.status = 'finished'
    )
  );

create policy "Match players can view events"
  on match_events for select
  using (
    exists (
      select 1 from matches m
      where m.id = match_events.match_id
        and (m.player_a_id = auth.uid() or m.player_b_id = auth.uid())
    )
  );

create index idx_match_events_match_id on match_events(match_id);
create index idx_match_events_match_seq on match_events(match_id, sequence_id);

-- ── Match Results ────────────────────────────────────────────────

create table if not exists match_results (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references matches(id) on delete cascade unique,
  tower_a_hp integer not null,
  tower_b_hp integer not null,
  total_rounds integer not null,
  efficiency_a integer not null,
  efficiency_b integer not null,
  rating_change_a integer not null default 0,
  rating_change_b integer not null default 0,
  created_at timestamptz not null default now()
);

alter table match_results enable row level security;

create policy "Anyone can view match results"
  on match_results for select
  using (true);

-- ── Player Ratings ───────────────────────────────────────────────

create table if not exists player_ratings (
  player_id uuid primary key references auth.users(id),
  rating integer not null default 1200,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  k_factor integer not null default 40,
  updated_at timestamptz not null default now()
);

alter table player_ratings enable row level security;

create policy "Anyone can view ratings"
  on player_ratings for select
  using (true);

create policy "System can update ratings"
  on player_ratings for update
  using (auth.uid() = player_id);

create policy "Players can insert own rating"
  on player_ratings for insert
  with check (auth.uid() = player_id);

-- ── Unit Slots (Persistent Unit Identity) ────────────────────────

create table if not exists unit_slots (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id),
  name text not null,
  unit_class text not null check (unit_class in ('warrior', 'lancer', 'archer', 'monk', 'scout')),
  memory_entries jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table unit_slots enable row level security;

create policy "Players can view own unit slots"
  on unit_slots for select
  using (auth.uid() = player_id);

create policy "Players can insert own unit slots"
  on unit_slots for insert
  with check (auth.uid() = player_id);

create policy "Players can update own unit slots"
  on unit_slots for update
  using (auth.uid() = player_id);

create policy "Players can delete own unit slots"
  on unit_slots for delete
  using (auth.uid() = player_id);

create index idx_unit_slots_player on unit_slots(player_id);

-- ── Player API Keys (Encrypted) ─────────────────────────────────

create table if not exists player_api_keys (
  player_id uuid primary key references auth.users(id),
  encrypted_key text not null,
  key_hint text not null, -- last 4 chars for display
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table player_api_keys enable row level security;

create policy "Players can view own API key metadata"
  on player_api_keys for select
  using (auth.uid() = player_id);

create policy "Players can insert own API key"
  on player_api_keys for insert
  with check (auth.uid() = player_id);

create policy "Players can update own API key"
  on player_api_keys for update
  using (auth.uid() = player_id);
