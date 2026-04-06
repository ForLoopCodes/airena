create table if not exists match_lesson_summaries (
  id bigserial primary key,
  team_key text not null,
  match_id text not null,
  match_type text not null,
  enemy_comp text not null,
  map_shape text not null,
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_match_lesson_summaries_team_created
  on match_lesson_summaries(team_key, created_at desc);

create index if not exists idx_match_lesson_summaries_filters
  on match_lesson_summaries(team_key, match_type, enemy_comp, map_shape, created_at desc);

create table if not exists team_strategy_profiles (
  team_key text primary key,
  profile jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists idx_team_strategy_profiles_updated
  on team_strategy_profiles(updated_at desc);
