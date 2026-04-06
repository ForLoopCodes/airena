-- Add moneymatch fields to existing matches table
ALTER TABLE matches
  ADD COLUMN is_moneymatch boolean NOT NULL DEFAULT false,
  ADD COLUMN bet_amount_lamports bigint DEFAULT NULL,
  ADD COLUMN escrow_status text DEFAULT NULL
    CHECK (escrow_status IN ('awaiting_deposits', 'funded', 'paid_out', 'refunded', 'cancelled'));

-- Transaction ledger for all moneymatch SOL movements
CREATE TABLE IF NOT EXISTS moneymatch_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES auth.users(id),
  tx_type text NOT NULL CHECK (tx_type IN ('deposit', 'payout', 'dev_fee', 'refund')),
  amount_lamports bigint NOT NULL,
  sol_signature text,
  wallet_address text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirming', 'confirmed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);

ALTER TABLE moneymatch_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Players can view own transactions"
  ON moneymatch_transactions FOR SELECT
  USING (auth.uid() = player_id);

CREATE POLICY "Anyone can view transactions of finished matches"
  ON moneymatch_transactions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM matches m
      WHERE m.id = moneymatch_transactions.match_id AND m.status = 'finished'
    )
  );

CREATE POLICY "Service role can manage transactions"
  ON moneymatch_transactions FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX idx_moneymatch_tx_match ON moneymatch_transactions(match_id);
CREATE INDEX idx_moneymatch_tx_player ON moneymatch_transactions(player_id);
CREATE INDEX idx_moneymatch_tx_sig ON moneymatch_transactions(sol_signature);

-- Player wallet addresses
CREATE TABLE IF NOT EXISTS player_wallets (
  player_id uuid PRIMARY KEY REFERENCES auth.users(id),
  wallet_address text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE player_wallets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view wallets"
  ON player_wallets FOR SELECT
  USING (true);

CREATE POLICY "Players can insert own wallet"
  ON player_wallets FOR INSERT
  WITH CHECK (auth.uid() = player_id);

CREATE POLICY "Players can update own wallet"
  ON player_wallets FOR UPDATE
  USING (auth.uid() = player_id);

CREATE POLICY "Service role can manage wallets"
  ON player_wallets FOR ALL
  USING (auth.role() = 'service_role');
