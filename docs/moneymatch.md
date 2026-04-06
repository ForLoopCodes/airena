# Moneymatch System

Real-money SOL wagering for Eval Arena matches. Players deposit SOL into a shared escrow wallet, play the match, and the winner receives the pot minus a dev fee.

## Overview

A **moneymatch** is a standard Eval Arena match with a SOL wager attached. Both players deposit the same bet amount into a server-controlled escrow wallet before the match starts. After the match:

- **Winner** receives the total pot minus a configurable dev fee (default 2%)
- **Draw** triggers full refunds to both players (no dev fee)
- **Dev fee** is sent to a separate developer wallet

All transactions happen on Solana mainnet-beta. Tests mock the network and never hit a real RPC.

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌─────────────────┐
│   Client     │────▶│  API Routes  │────▶│  Match Manager  │
│  (Svelte)    │◀────│  (SvelteKit) │◀────│  (matchStore)   │
└─────────────┘     └──────────────┘     └─────────────────┘
                           │                      │
                           ▼                      ▼
                    ┌──────────────┐     ┌─────────────────┐
                    │   Supabase   │     │  Solana Escrow   │
                    │   (persist)  │     │  (on-chain)      │
                    └──────────────┘     └─────────────────┘
```

### Key Design Decisions

- **Single shared escrow wallet** — One Keypair held server-side. All deposits go in, all payouts/refunds go out.
- **In-memory state during match** — `matchStore.ts` holds live match + deposit state in a `Map<string, MatchLobbyState>`.
- **Supabase for persistence** — Match metadata, transaction ledger, and player wallets are persisted to Postgres.
- **SSE for real-time updates** — Deposit verification events are broadcast to lobby clients via Server-Sent Events.
- **Sequential deposit verification** — Each deposit is verified independently with retry logic (up to 10 retries, 3s polling).

## Flow

```
 Player A                   Server                    Player B
    │                         │                          │
    ├── POST /moneymatch ────▶│                          │
    │   (create match)        │                          │
    │◀── { matchId, escrow } ─┤                          │
    │                         │                          │
    │                         │◀── POST /moneymatch/:id/join
    │                         │    (join match)          │
    │                         ├── { escrow, betAmount } ─▶│
    │                         │                          │
    ├── SOL transfer ────────▶│ (on-chain)               │
    ├── POST /deposit ───────▶│                          │
    │   (verify tx)           │                          │
    │◀── { verified: true } ──┤                          │
    │                         │── SSE: depositVerified ──▶│
    │                         │                          │
    │                         │◀── SOL transfer ─────────┤
    │                         │◀── POST /deposit ────────┤
    │                         │── { verified: true } ───▶│
    │◀── SSE: depositVerified ┤                          │
    │                         │                          │
    │   escrowStatus = 'funded'                          │
    │                         │                          │
    ├── Ready up ────────────▶│◀── Ready up ─────────────┤
    │                         │                          │
    │         ┌── MATCH RUNS ──┐                         │
    │         └── MATCH ENDS ──┘                         │
    │                         │                          │
    │   Winner? ── payoutWinner() ── SOL to winner       │
    │   Draw?   ── refundDeposit() x2 ── SOL back       │
    │                         │                          │
```

## API Reference

### POST `/api/moneymatch` — Create Moneymatch

Creates a new moneymatch and returns the match ID and escrow address.

**Request body:**
```json
{
  "displayName": "Alice",
  "betAmountSol": 0.1,
  "walletAddress": "<solana-public-key>"
}
```

**Validation:**
- `displayName` required
- `betAmountSol` must be between 0.01 and 100
- `walletAddress` must be a valid Solana public key

**Response (200):**
```json
{
  "matchId": "a1b2c3d4",
  "escrowAddress": "<escrow-public-key>"
}
```

**Errors:** `401` (not authenticated), `400` (validation failure)

### GET `/api/moneymatch` — List Active Moneymatches

Returns all moneymatch lobbies waiting for opponents.

**Response (200):**
```json
{
  "matches": [
    {
      "matchId": "a1b2c3d4",
      "betAmountSol": 0.1,
      "betAmountLamports": 100000000,
      "creatorDisplayName": "Alice",
      "createdAt": "2026-03-15T...",
      "hasOpponent": false,
      "escrowStatus": "awaiting_deposits"
    }
  ]
}
```

### POST `/api/moneymatch/:id/join` — Join Moneymatch

Joins an existing moneymatch as Player B.

**Request body:**
```json
{
  "displayName": "Bob",
  "walletAddress": "<solana-public-key>"
}
```

**Response (200):**
```json
{
  "success": true,
  "escrowAddress": "<escrow-public-key>",
  "betAmountLamports": 100000000
}
```

**Errors:** `401`, `404` (match not found), `400` (not a moneymatch, match full, invalid wallet)

### POST `/api/moneymatch/:id/deposit` — Verify Deposit

After sending SOL on-chain, the client calls this to verify the transaction.

**Request body:**
```json
{
  "txSignature": "<solana-tx-signature>",
  "walletAddress": "<sender-wallet>"
}
```

**Response (200):**
```json
{
  "verified": true,
  "escrowStatus": "awaiting_deposits"  // or "funded" if both deposited
}
```

**Errors:** `401`, `404`, `400` (already funded, already verified, verification failure), `403` (not a participant)

## Escrow System

### Configuration (`src/lib/server/solana/config.ts`)

| Function | Description |
|----------|-------------|
| `getSolanaConnection()` | RPC connection (uses `SOLANA_RPC_URL` or defaults to cluster URL) |
| `getEscrowKeypair()` | Escrow wallet keypair from `ESCROW_WALLET_PRIVATE_KEY` (bs58-encoded) |
| `getEscrowPublicKey()` | Public key of escrow wallet |
| `getDevFeeWallet()` | Dev fee destination from `DEV_FEE_WALLET_ADDRESS` |
| `getDevFeeBps()` | Fee in basis points from `DEV_FEE_BPS` (default: 200 = 2%) |
| `solToLamports(sol)` | Converts SOL to lamports (bigint) |
| `lamportsToSol(lamports)` | Converts lamports to SOL (number) |

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `ESCROW_WALLET_PRIVATE_KEY` | Yes | bs58-encoded secret key of escrow wallet |
| `DEV_FEE_WALLET_ADDRESS` | Yes | Solana public key for dev fee collection |
| `DEV_FEE_BPS` | No | Fee in basis points (default: 200 = 2%) |
| `SOLANA_NETWORK` | No | `devnet` or `mainnet-beta` (default: mainnet-beta) |
| `SOLANA_RPC_URL` | No | Custom RPC endpoint (e.g. Helius). Server-side only — never exposed to browser. |

### Deposit Verification (`verifyDeposit`)

1. Polls `connection.getTransaction()` up to 10 times (3s intervals)
2. Checks that the escrow wallet appears in the transaction's account keys
3. Verifies `postBalance - preBalance >= expectedLamports` for escrow
4. Confirms the transaction sender (account[0]) matches the player's wallet
5. Updates `moneymatch_transactions` record to `confirmed`

### Payout (`payoutWinner`)

1. Calculates dev fee: `totalPot * devFeeBps / 10000`
2. Creates a `Transaction` with transfer to winner (pot - fee)
3. If fee > 0, adds a second transfer to the dev fee wallet
4. Signs and sends via `sendAndConfirmTransaction`
5. Inserts `payout` and `dev_fee` records to the transaction ledger
6. Updates match `escrow_status` to `paid_out`

### Refund (`refundDeposit`)

1. Creates a single transfer from escrow to the player's wallet
2. Signs and sends via `sendAndConfirmTransaction`
3. Inserts `refund` record to the transaction ledger

### Match Result Handling (`handleMoneyMatchPayout`)

Called after match ends with the winner (`'A'`, `'B'`, or `'draw'`):

- **Draw:** Refunds both players, sets `escrow_status = 'refunded'`
- **Win:** Pays out winner with full pot (2x bet), calculates and deducts dev fee
- **Guard clauses:** Silently returns if match not found, not a moneymatch, or no bet amount

## Database Schema

### `matches` table (extended columns)

| Column | Type | Description |
|--------|------|-------------|
| `is_moneymatch` | `boolean` | Whether this match has a wager |
| `bet_amount_lamports` | `bigint` | Bet amount in lamports (null for regular matches) |
| `escrow_status` | `text` | One of: `awaiting_deposits`, `funded`, `paid_out`, `refunded`, `cancelled` |

### `moneymatch_transactions` table

| Column | Type | Description |
|--------|------|-------------|
| `id` | `uuid` | Primary key |
| `match_id` | `text` | FK to matches |
| `player_id` | `uuid` | FK to auth.users |
| `tx_type` | `text` | `deposit`, `payout`, `dev_fee`, or `refund` |
| `amount_lamports` | `bigint` | Transaction amount |
| `sol_signature` | `text` | Solana transaction signature |
| `wallet_address` | `text` | Wallet involved |
| `status` | `text` | `pending`, `confirming`, `confirmed`, `failed` |
| `created_at` | `timestamptz` | Auto-set |
| `confirmed_at` | `timestamptz` | Set on confirmation |

**Indices:** `match_id`, `player_id`, `sol_signature`

**RLS Policies:**
- Players can view own transactions
- Anyone can view transactions of finished matches
- Service role has full access

### `player_wallets` table

| Column | Type | Description |
|--------|------|-------------|
| `player_id` | `uuid` | PK, FK to auth.users |
| `wallet_address` | `text` | Player's Solana wallet |
| `linked_at` | `timestamptz` | When linked |

**RLS Policies:** Anyone can view, players can insert/update own, service role full access.

## Client Integration

### Components

- **`DepositBanner.svelte`** — Shows deposit status for both players, handles SOL transfer + verification. Displays escrow address, transaction links to Solana Explorer, and deposit/verification progress.
- **`LobbyOverlay.svelte`** — Main lobby UI. Shows moneymatch info via `DepositBanner`, disables "Ready Up" button until `escrowStatus === 'funded'`.

### SSE Events

The `lobbyDepositVerified` event is broadcast when a deposit is verified:

```json
{
  "type": "lobbyDepositVerified",
  "slot": "A",
  "escrowStatus": "awaiting_deposits",
  "txSignature": "<sig>"
}
```

The `lobbySync` event includes moneymatch info:

```json
{
  "type": "lobbySync",
  "moneymatch": {
    "betAmountLamports": 100000000,
    "escrowStatus": "funded",
    "escrowAddress": "<address>",
    "playerADeposited": true,
    "playerBDeposited": true,
    "playerATxSignature": "<sig>",
    "playerBTxSignature": "<sig>"
  }
}
```

### Wallet Connection

The client uses `WalletState` to manage Phantom/Solflare wallet connections. The `DepositBanner` calls `wallet.sendSol()` to initiate the on-chain transfer, then POSTs the tx signature to `/api/moneymatch/:id/deposit` for server-side verification.

## Security Considerations

1. **Env var security** — `ESCROW_WALLET_PRIVATE_KEY` must never be exposed client-side. It's only accessed in `$lib/server/` modules.
2. **Row Level Security** — All moneymatch tables have RLS enabled. Players can only view their own transactions. Service role is required for writes.
3. **Sender verification** — `verifyDeposit` checks that `transaction.accounts[0]` matches the claimed player wallet, preventing deposit spoofing.
4. **Deposit amount validation** — Verifies `received >= expected` lamports, not just tx existence.
5. **Double-deposit prevention** — The deposit endpoint checks `deposit.verified` before proceeding.
6. **Participant-only deposits** — Returns 403 if the authenticated user is not playerA or playerB.
7. **Escrow status gating** — `canStartMatch` requires `escrowStatus === 'funded'` for moneymatches. Players cannot ready up until both deposits are confirmed.

## Known Limitations

1. **No auto-refund for abandoned matches** — If a match is created but never played (player disconnects, opponent never joins), deposits remain in escrow. Manual intervention required.
2. **No payout retry** — If `payoutWinner` fails (network error, insufficient SOL for fees), the error is logged but not retried. Manual recovery needed.
3. **In-memory state volatility** — Server restart loses all active match state. Matches with `escrowStatus = 'funded'` that were mid-game would need manual refunds.
4. **Single escrow wallet** — All moneymatches share one escrow. A Solana balance issue affects all active matches.
5. **No partial refund** — If one player deposits but the other doesn't, there's no automatic timeout/refund mechanism.
6. **No rate limiting** — Deposit verification retries up to 10 times with 3s waits (30s total). No circuit breaker for repeated failures.

## Testing

### Running Tests

```bash
npm run test:unit           # Run all unit tests
npx vitest run --grep moneymatch  # Run moneymatch tests only
```

### Test Files

| File | Coverage |
|------|----------|
| `src/lib/server/solana/config.test.ts` | `solToLamports`, `lamportsToSol`, `getDevFeeBps`, `getSolanaNetwork`, `getEscrowKeypair`, `getEscrowPublicKey`, `getDevFeeWallet` |
| `src/lib/server/match/matchStore.test.ts` | `createMoneymatch`, `getMatch`, `joinMatch`, `canStartMatch`, `deleteMatch`, `setReady`, `submitSquad` |
| `src/lib/server/solana/escrow.test.ts` | `verifyDeposit`, `payoutWinner`, `refundDeposit`, `handleMoneyMatchPayout` |
| `src/lib/server/match/matchManager.test.ts` | `createNewMoneymatch`, `joinExistingMatch`, `getLobbyState`, `broadcastDepositVerified`, `setPlayerReady` |
| `src/routes/api/moneymatch/moneymatch.test.ts` | All API route handlers (create, list, join, deposit) |

### Mocking Strategy

All server modules use SvelteKit's `$env/dynamic/private` and `$lib/server/supabase`. Tests mock:

- **`$env/dynamic/private`** — Controlled env vars per test
- **`$lib/server/supabase`** — Chainable query builder (`from().insert()`, `from().update().eq()`)
- **`@solana/web3.js`** — `sendAndConfirmTransaction` for payout/refund tests
- **`./config.js`** — Solana connection and keypair functions
- **`../match/matchStore.js`** — `getMatch` for escrow tests

Test keypairs are generated at module scope with `Keypair.generate()` so `PublicKey` operations work correctly.
