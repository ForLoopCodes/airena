# Match Lifecycle & Data Flow

## Overview

A match progresses through distinct phases: lobby creation, player joining, squad submission, ready confirmation, countdown, the game loop, and post-match results.

```
create ──► join ──► squad lock (×2) ──► ready (×2) ──► countdown ──► game loop ──► results
```

## Lobby Phase

### Match Creation

1. Player A calls `POST /api/match` or `POST /api/match/quick-play`
2. Server generates an 8-character alphanumeric match ID and random seed
3. `MatchLobbyState` is created in memory with `phase: 'lobby'`
4. Client navigates to lobby screen (`appState.goToLobby()`)

Quick-play scans for existing open lobbies first. If one is found, the player joins as Player B instead of creating a new match.

### Player Joining

1. Player B calls `POST /api/match/{id}/join` (or arrives via quick-play)
2. Server sets `playerB` on the `MatchLobbyState`
3. Lobby SSE broadcasts `lobbyPlayerJoined` to all listeners

### Squad Submission

1. Each player configures 5 units in the SquadBuilder (class, name, model, temperature, maxTokens, prompt)
2. Client calls `POST /api/match/{id}/squad` with the `SquadSelectionRequest`
3. API key is either provided directly or resolved from the player's saved encrypted key (sentinel `"__saved__"`)
4. Server validates: exactly 5 units, prompts under 3000 chars, temperature 0-2, maxTokens 512-2048
5. Lobby SSE broadcasts `lobbySquadLocked` with unit summaries (class, model, name only)

### Ready Flow

1. Each player toggles ready via `POST /api/match/{id}/ready`
2. Lobby SSE broadcasts `lobbyReadyState` with both players' ready booleans
3. When both players are ready, `shouldStart: true` is returned and the countdown begins

### Lobby SSE Events

The lobby uses a separate SSE stream (`GET /api/match/{id}/lobby-stream`) with no authentication requirement.

| Event | Payload |
|---|---|
| `lobbySync` | Full lobby snapshot (sent to new connections) |
| `lobbyPlayerJoined` | `{ playerId, displayName, slot }` |
| `lobbySquadLocked` | `{ playerId, unitSummaries }` |
| `lobbyReadyState` | `{ playerA: bool, playerB: bool }` |
| `lobbyCountdown` | `{ secondsRemaining }` (3, 2, 1) |
| `lobbyMatchStarting` | `{ matchId }` |

Heartbeat: SSE comment (`: heartbeat`) every 15 seconds.

## Countdown & Match Start

1. Server broadcasts countdown (3... 2... 1...) with 1-second intervals
2. Broadcasts `lobbyMatchStarting`
3. Calls `initializeGameState()`:
   - Generates the map from the match seed via `generateMap(seed)`
   - Computes spawn positions for 10 units (5 per team) avoiding tower tiles
   - Builds `MutableUnit` objects with IDs like `a_warrior_0`, `b_scout_1`
   - Populates `unitConfigs` (per-unit LLM settings) and `prompts` maps
   - Sets `phase: 'running'`
4. Creates an `EventBroadcaster` and starts `runMatch()` as a background async task

## Game Phase

### Turn Resolution Loop

Each round (up to 10 total) follows this sequence:

```
For each round:
  1. Compute turn order (speed-sorted, seed-based tiebreak)
  2. Reset global reveal and active defends
  3. Broadcast roundStart

  For each unit in turn order (if alive):
    4. Build LLM prompt (system message + user prompt with game state)
    5. Call OpenRouter API with unit's configured model/temperature/maxTokens
    6. Parse response (extract thinking, extract JSON action)
    7. Validate action (range, cooldown, LoS, occupancy checks)
    8. Execute action (mutate GameState)
    9. Broadcast turnStart, turnResolve
    10. Broadcast unitDeath events (if any kills)
    11. Broadcast towerDamage (if applicable)
    12. Broadcast cooldownUpdate, visibilityUpdate
    13. Check tower destruction → end match if destroyed
    14. 100ms delay between turns

  15. Store round events for next round's LLM context
  16. Decrement all cooldowns
  17. Broadcast roundEnd
```

### LLM Call Pipeline (per unit)

```
buildSystemMessage(unit)     → static rules, class stats, ability schema
buildUserPrompt(unit, state) → commander prompt + memory + events + game state JSON
callOpenRouter(apiKey, messages, config, timeout)
parseResponse(raw)           → extract <thinking>, extract JSON, validate structure
validateAction(unit, action, state)
executeAction(unit, action, state) → mutate state, return ResolvedAction
```

On any failure (timeout, API error, parse error, invalid action), the unit performs a `wait` action.

### SSE Game Events

The game stream (`GET /api/match/{id}/stream`) requires authentication to determine viewer role.

| Event | Description |
|---|---|
| `matchInit` | Full initial state: map, all units, towers, turn order |
| `roundStart` | Round number, turn order, alive units |
| `turnStart` | Active unit info (id, class, team, position, hp) |
| `turnResolve` | Resolved action, LLM metadata (model, time, tokens, thinking) |
| `unitDeath` | Unit died (id, killer, position) |
| `towerDamage` | Tower hit (tower, damage, hp after, attacker) |
| `visibilityUpdate` | Updated visible tiles and enemies |
| `cooldownUpdate` | Unit cooldown change |
| `roundEnd` | Round summary, tower HPs |
| `matchEnd` | Winner, win condition, efficiency scores |
| `promptReveal` | All unit prompts revealed post-match |
| `stateSnapshot` | Full state for reconnecting clients |
| `heartbeat` | Keep-alive every 30 seconds |

### SSE Envelope Format

Every event is wrapped in an `EventEnvelope`:

```json
{
  "matchId": "abc12345",
  "timestamp": 1709337600000,
  "sequenceId": 42,
  "payload": {
    "type": "turnResolve",
    ...
  }
}
```

SSE wire format:
```
event: turnResolve
id: 42
data: {"matchId":"abc12345","timestamp":...,"sequenceId":42,"payload":{...}}

```

### Fog of War Filtering

Events are filtered per-connection before transmission:

| Viewer Role | Filtering |
|---|---|
| Spectator | Receives all events unfiltered |
| Player (own units) | `turnResolve` events pass through with full LLM data |
| Player (enemy units) | `turnResolve` events have `rawLlmResponse` and `thinkingContent` stripped |

The `viewerRole` field is injected into `matchInit` and `stateSnapshot` events per-connection.

### Reconnection

1. Client tracks `lastSequenceId` from processed events
2. On disconnect, exponential backoff reconnection (1s base, max 30s, 10 attempts)
3. Reconnect request includes `?lastSequenceId=N`
4. Server behavior:
   - If `lastSequenceId > 0`: replays all events with `sequenceId > N`
   - If `lastSequenceId === 0` and game is running: sends a full `stateSnapshot` instead

## Post-Match

1. `matchEnd` event is broadcast with winner, win condition, final state, and efficiency scores
2. `promptReveal` event exposes all unit prompts to all viewers
3. Client transitions: `playing` → `results` (after animation queue drains)
4. Death reflections are generated for all units and stored in unit memory
5. "Play Again" resets `matchState` and returns to menu

### Win Conditions

| Condition | Trigger |
|---|---|
| `tower_destroyed` | A tower reaches 0 HP during any turn |
| `timeout_tower_hp` | Round 10 ends: team with higher tower HP wins |
| `timeout_unit_hp` | Tower HP tied: team with higher total unit HP wins |
| `draw` | Both tower HP and unit HP are tied |
