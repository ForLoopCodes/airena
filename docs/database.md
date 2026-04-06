# Database Schema

All tables are in the Supabase Postgres database with Row Level Security (RLS) enabled. Migrations are in `supabase/migrations/`.

## Tables

### `matches`

Match lifecycle tracking.

**Migration:** `20260221000000_game_tables.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `id` | text | NOT NULL | — | **PK**. 8-char alphanumeric |
| `player_a_id` | uuid | NOT NULL | — | FK → `auth.users(id)` |
| `player_b_id` | uuid | NULL | — | FK → `auth.users(id)` |
| `status` | text | NOT NULL | `'lobby'` | CHECK: `lobby`, `running`, `finished` |
| `winner` | text | NULL | — | CHECK: `A`, `B`, `draw` |
| `win_condition` | text | NULL | — | CHECK: `tower_destroyed`, `timeout_tower_hp`, `timeout_unit_hp`, `draw` |
| `match_seed` | integer | NOT NULL | — | Seed for deterministic map generation |
| `map_data` | jsonb | NULL | — | Serialized map state |
| `created_at` | timestamptz | NOT NULL | `now()` | |
| `started_at` | timestamptz | NULL | — | |
| `finished_at` | timestamptz | NULL | — | |

**RLS Policies:**

| Policy | Operation | Expression |
|---|---|---|
| Players can view their own matches | SELECT | `auth.uid() = player_a_id OR auth.uid() = player_b_id` |
| Anyone can view finished matches | SELECT | `status = 'finished'` |
| Authenticated users can create matches | INSERT | `auth.uid() = player_a_id` |
| Players can update their own lobby matches | UPDATE | `auth.uid() IN (player_a_id, player_b_id) AND status = 'lobby'` |

---

### `match_squads`

Per-team unit configurations for a match.

**Migration:** `20260221000000_game_tables.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | **PK** |
| `match_id` | text | NOT NULL | — | FK → `matches(id)` ON DELETE CASCADE |
| `player_id` | uuid | NOT NULL | — | FK → `auth.users(id)` |
| `team` | text | NOT NULL | — | CHECK: `A`, `B` |
| `units` | jsonb | NOT NULL | — | Array of unit configs |
| `created_at` | timestamptz | NOT NULL | `now()` | |

**Unique:** `(match_id, team)` — one squad per team per match.

**RLS Policies:**

| Policy | Operation | Expression |
|---|---|---|
| Players can view own squad | SELECT | `auth.uid() = player_id` |
| Squads visible after match finished | SELECT | `EXISTS (SELECT 1 FROM matches WHERE id = match_id AND status = 'finished')` |
| Players can insert own squad | INSERT | `auth.uid() = player_id` |

---

### `match_events`

Replay event log with monotonic sequence IDs.

**Migration:** `20260221000000_game_tables.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | NOT NULL | IDENTITY | **PK** |
| `match_id` | text | NOT NULL | — | FK → `matches(id)` ON DELETE CASCADE |
| `sequence_id` | integer | NOT NULL | — | Monotonic per match |
| `event_type` | text | NOT NULL | — | |
| `payload` | jsonb | NOT NULL | — | |
| `created_at` | timestamptz | NOT NULL | `now()` | |

**Unique:** `(match_id, sequence_id)`

**Indexes:**
- `idx_match_events_match_id` on `(match_id)`
- `idx_match_events_match_seq` on `(match_id, sequence_id)`

**RLS Policies:**

| Policy | Operation | Expression |
|---|---|---|
| Anyone can view events of finished matches | SELECT | `EXISTS (SELECT 1 FROM matches WHERE id = match_id AND status = 'finished')` |
| Match players can view events | SELECT | `EXISTS (SELECT 1 FROM matches WHERE id = match_id AND (player_a_id = auth.uid() OR player_b_id = auth.uid()))` |

---

### `match_results`

Post-match summary with scores and rating changes.

**Migration:** `20260221000000_game_tables.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | **PK** |
| `match_id` | text | NOT NULL | — | FK → `matches(id)` ON DELETE CASCADE, **UNIQUE** |
| `tower_a_hp` | integer | NOT NULL | — | |
| `tower_b_hp` | integer | NOT NULL | — | |
| `total_rounds` | integer | NOT NULL | — | |
| `efficiency_a` | integer | NOT NULL | — | |
| `efficiency_b` | integer | NOT NULL | — | |
| `rating_change_a` | integer | NOT NULL | `0` | |
| `rating_change_b` | integer | NOT NULL | `0` | |
| `created_at` | timestamptz | NOT NULL | `now()` | |

**RLS Policies:**

| Policy | Operation | Expression |
|---|---|---|
| Anyone can view match results | SELECT | `true` |

No INSERT/UPDATE/DELETE policies — only the service role can write.

---

### `player_ratings`

Elo rating and win/loss record.

**Migration:** `20260221000000_game_tables.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `player_id` | uuid | NOT NULL | — | **PK**, FK → `auth.users(id)` |
| `rating` | integer | NOT NULL | `1200` | Starting Elo |
| `wins` | integer | NOT NULL | `0` | |
| `losses` | integer | NOT NULL | `0` | |
| `draws` | integer | NOT NULL | `0` | |
| `k_factor` | integer | NOT NULL | `40` | Decreases to 20 as games are played |
| `updated_at` | timestamptz | NOT NULL | `now()` | |

Auto-provisioned on first login via `hooks.server.ts`.

**RLS Policies:**

| Policy | Operation | Expression |
|---|---|---|
| Anyone can view ratings | SELECT | `true` |
| System can update ratings | UPDATE | `auth.uid() = player_id` |
| Players can insert own rating | INSERT | `auth.uid() = player_id` |

---

### `unit_slots`

Persistent unit identity with memory.

**Migration:** `20260221000000_game_tables.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | **PK** |
| `player_id` | uuid | NOT NULL | — | FK → `auth.users(id)` |
| `name` | text | NOT NULL | — | |
| `unit_class` | text | NOT NULL | — | CHECK: `warrior`, `lancer`, `archer`, `monk`, `scout` |
| `memory_entries` | jsonb | NOT NULL | `'[]'::jsonb` | Array of `UnitMemoryEntry` |
| `created_at` | timestamptz | NOT NULL | `now()` | |
| `updated_at` | timestamptz | NOT NULL | `now()` | |

**Indexes:**
- `idx_unit_slots_player` on `(player_id)`

**RLS Policies:** Full CRUD for own rows (`auth.uid() = player_id`).

---

### `player_api_keys`

Encrypted OpenRouter API keys.

**Migration:** `20260221000000_game_tables.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `player_id` | uuid | NOT NULL | — | **PK**, FK → `auth.users(id)` |
| `encrypted_key` | text | NOT NULL | — | AES-256-GCM encrypted |
| `key_hint` | text | NOT NULL | — | Last 4 chars for display |
| `created_at` | timestamptz | NOT NULL | `now()` | |
| `updated_at` | timestamptz | NOT NULL | `now()` | |

**RLS Policies:**

| Policy | Operation | Expression |
|---|---|---|
| Players can view own API key metadata | SELECT | `auth.uid() = player_id` |
| Players can insert own API key | INSERT | `auth.uid() = player_id` |
| Players can update own API key | UPDATE | `auth.uid() = player_id` |

Note: No DELETE policy — deletion is handled via the service role.

---

### `loadouts`

Saved squad presets.

**Migration:** `20260225000000_loadouts.sql`

| Column | Type | Nullable | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | **PK** |
| `player_id` | uuid | NOT NULL | — | FK → `auth.users(id)` |
| `name` | text | NOT NULL | — | |
| `is_last_used` | boolean | NOT NULL | `false` | Auto-saved "Last Used" flag |
| `model` | text | NOT NULL | — | Default model for the loadout |
| `units` | jsonb | NOT NULL | — | Array of 5 unit configs |
| `created_at` | timestamptz | NOT NULL | `now()` | |
| `updated_at` | timestamptz | NOT NULL | `now()` | |

**Unique:** `loadouts_name_player_unique` on `(player_id, name)`

**Indexes:**
- `idx_loadouts_player` on `(player_id)`
- `idx_loadouts_last_used` on `(player_id)` WHERE `is_last_used = true` (partial)

**RLS Policies:** Full CRUD for own rows (`auth.uid() = player_id`).

---

## Entity Relationships

```
auth.users
  ├── 1:N ──► matches (as player_a_id or player_b_id)
  ├── 1:N ──► match_squads
  ├── 1:1 ──► player_ratings
  ├── 1:N ──► unit_slots
  ├── 1:1 ──► player_api_keys
  └── 1:N ──► loadouts

matches
  ├── 1:N ──► match_squads (CASCADE DELETE)
  ├── 1:N ──► match_events (CASCADE DELETE)
  └── 1:1 ──► match_results (CASCADE DELETE)
```

## Notes

- No `updated_at` auto-update triggers exist. Application code must set `updated_at` manually.
- `match_results` has no write policies for authenticated users — only the server (service role) can insert results.
- Deleting an `auth.users` row would violate FK constraints on `player_ratings`, `unit_slots`, `player_api_keys`, and `loadouts` (no CASCADE).
