-- ── Loadouts (Squad Presets) ──────────────────────────────────────

create table if not exists loadouts (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id),
  name text not null,
  is_last_used boolean not null default false,
  model text not null,
  units jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint loadouts_name_player_unique unique(player_id, name)
);

alter table loadouts enable row level security;

create policy "Players can view own loadouts"
  on loadouts for select
  using (auth.uid() = player_id);

create policy "Players can insert own loadouts"
  on loadouts for insert
  with check (auth.uid() = player_id);

create policy "Players can update own loadouts"
  on loadouts for update
  using (auth.uid() = player_id);

create policy "Players can delete own loadouts"
  on loadouts for delete
  using (auth.uid() = player_id);

create index idx_loadouts_player on loadouts(player_id);
create index idx_loadouts_last_used on loadouts(player_id) where is_last_used = true;
