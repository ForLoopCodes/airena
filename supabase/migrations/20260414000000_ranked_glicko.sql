-- Ranked matchmaking with Glicko-2 rating system
-- Adds match_type to distinguish casual/moneymatch/ranked matches
-- Reworks player_ratings for Glicko-2 (rating, rd, volatility)

-- ── 1. Add match_type to matches ─────────────────────────────────
ALTER TABLE matches
  ADD COLUMN match_type text NOT NULL DEFAULT 'casual'
    CHECK (match_type IN ('casual', 'moneymatch', 'ranked'));

-- Backfill existing data
UPDATE matches SET match_type = 'moneymatch' WHERE is_moneymatch = true;

-- ── 2. Rework player_ratings for Glicko-2 ────────────────────────
-- Reset stale data (ratings were never computed — always 0/defaults)
UPDATE player_ratings SET rating = 1500, wins = 0, losses = 0, draws = 0;

ALTER TABLE player_ratings
  ALTER COLUMN rating SET DEFAULT 1500;

ALTER TABLE player_ratings
  ADD COLUMN rd numeric(10, 4) NOT NULL DEFAULT 350.0,
  ADD COLUMN volatility numeric(10, 6) NOT NULL DEFAULT 0.06,
  ADD COLUMN ranked_wins integer NOT NULL DEFAULT 0,
  ADD COLUMN ranked_losses integer NOT NULL DEFAULT 0,
  ADD COLUMN ranked_draws integer NOT NULL DEFAULT 0,
  ADD COLUMN last_rated_match_at timestamptz;

ALTER TABLE player_ratings
  DROP COLUMN IF EXISTS k_factor;

-- ── 3. Indexes ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_player_ratings_rating
  ON player_ratings(rating DESC);

CREATE INDEX IF NOT EXISTS idx_matches_match_type_status
  ON matches(match_type, status);
