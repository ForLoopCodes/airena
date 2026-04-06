create table if not exists team_strategy_lessons (
  id bigserial primary key,
  team_key text not null,
  lesson text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_team_strategy_lessons_team_key on team_strategy_lessons(team_key, created_at desc);

create table if not exists agent_failure_patterns (
  id bigserial primary key,
  slot_id uuid not null references unit_slots(id) on delete cascade,
  pattern text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_agent_failure_patterns_slot on agent_failure_patterns(slot_id, created_at desc);

create table if not exists agent_profiles (
  slot_id uuid primary key references unit_slots(id) on delete cascade,
  aggression integer not null default 0,
  survival integer not null default 0,
  objective_focus integer not null default 0,
  updated_at timestamptz not null default now()
);
