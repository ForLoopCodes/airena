# LLM & Prompt System

## Overview

Each unit in a match is controlled by an LLM. On every turn, the server builds a prompt with the unit's current game state, calls the OpenRouter API, parses the response into an action, validates it, and executes it. If anything fails, the unit waits.

## Per-Unit LLM Configuration

Each unit has independent LLM settings configured during squad submission:

| Setting | Range | Description |
|---|---|---|
| `model` | One of 6 models | OpenRouter model ID |
| `temperature` | 0 – 2 | Response randomness |
| `maxTokens` | 512 – 2048 | Max response length |

### Available Models

```
deepseek/deepseek-v3.2
anthropic/claude-sonnet-4
anthropic/claude-haiku-4
openai/gpt-4o
openai/gpt-4o-mini
google/gemini-2.0-flash-001
```

Defined in `src/lib/utils/models.ts`.

## Prompt Construction

Prompts are built in `src/lib/server/llm/promptBuilder.ts`. Each LLM call sends exactly two messages: a system message and a user message.

### System Message (`buildSystemMessage`)

Static rules and instructions. Contains:

1. **Game objective** — "destroy the enemy tower"
2. **Action schemas** — JSON format for all 4 action types:
   - `move`: `{ action: "move", target: [x, y] }`
   - `attack`: `{ action: "attack", target: "unitId" | "enemy_tower" }`
   - `ability`: `{ action: "ability", ... }` (class-specific params)
   - `wait`: `{ action: "wait" }`
3. **Response format** — optional `<thinking>` tags (1-3 sentences), then one JSON line, nothing after
4. **Unit stats** — class, HP, move speed, damage, attack range, speed/priority, vision range
5. **Terrain rules** — all 6 terrain types with gameplay effects
6. **Combat modifiers** — elevation damage reduction, drop damage
7. **Class ability description** — full ability details and JSON schema

### User Message (`buildUserPrompt`)

Dynamic per-turn context. Contains (in order):

1. **Commander's instructions** — the player's custom prompt, fenced with `---`
2. **Past experience** — unit memory entries (last 10, max 2000 chars), if any
3. **Events from last round** — human-readable event strings from the previous round
4. **Current game state** — Full JSON object:

```json
{
  "round": 3,
  "max_rounds": 10,
  "you": {
    "id": "a_warrior_0",
    "class": "warrior",
    "hp": 65, "max_hp": 80,
    "position": [12, 8],
    "terrain_here": "grass",
    "move_speed": 3, "effective_move_speed": 3,
    "damage": 20, "attack_range": 1, "effective_attack_range": 1,
    "ability_cooldown": 0,
    "active_passives": [],
    "status": []
  },
  "friendly_tower": { "position": [2, 16], "hp": 100 },
  "enemy_tower": { "position": [29, 16], "hp": 85 },
  "visible_allies": [
    { "id": "a_archer_0", "class": "archer", "hp": 35, "position": [10, 6] }
  ],
  "visible_enemies": [
    { "id": "b_scout_0", "class": "scout", "hp": 20, "position": [14, 9] }
  ],
  "visible_terrain": [
    { "pos": [13, 8], "type": "bush" }
  ],
  "global_reveal_active": false,
  "turn_order_this_round": ["b_scout_0", "a_scout_0", "a_warrior_0", ...]
}
```

Active passives are computed dynamically (e.g., archer on elevation: `"HIGH_GROUND active: attack range is 5"`).

## OpenRouter API Call

Handled in `src/lib/server/llm/openrouter.ts`.

- **Endpoint:** `POST https://openrouter.ai/api/v1/chat/completions`
- **Headers:** `HTTP-Referer: https://eval.bet`, `X-Title: Eval Arena`
- **Timeout:** Enforced via `AbortController` (default timeout)
- **Request body:** `{ model, messages, temperature, max_tokens }`

### Return Type

```typescript
type LlmCallResult =
  | { response: string; responseTimeMs: number; tokensUsed: number; model: string }
  | { error: 'timeout' | 'api_error' | 'parse_error'; responseTimeMs: number; model: string };
```

Response time is always measured. Token count defaults to 0 if not reported by the API.

## Response Parsing

Handled in `src/lib/server/llm/responseParser.ts`.

### Pipeline

1. **Extract thinking** — regex match `<thinking>...</thinking>`, store content
2. **Strip thinking tags** — remove from response text
3. **Handle truncated thinking** — if unclosed `<thinking>` tag, use only text before it
4. **Extract JSON** — three strategies in order:
   - Direct `JSON.parse` of full text
   - Markdown code block extraction (`` ```json ... ``` ``)
   - Brace scanning (first `{` to last `}`)
5. **Parse JSON** — `JSON.parse` the candidate
6. **Validate structure** — must be object with string `action` field
7. **Action-specific parsing:**
   - `move`: requires `target` as `[int, int]`
   - `attack`: requires `target` as string (unit ID or `"enemy_tower"`)
   - `ability`: optional `target` and `direction` (8 compass values)
   - `wait`: no additional fields

### Result

```typescript
type ParseResult =
  | { ok: true; action: UnitAction; thinking: string | null }
  | { ok: false; reason: string; thinking: string | null };
```

Thinking content is always extracted and returned regardless of parse success/failure.

## Error Handling

Any failure in the LLM pipeline causes the unit to perform a `wait` action:

| Failure | Wait Reason |
|---|---|
| API timeout | `llm_timeout` |
| API error (non-200, network) | `llm_error` |
| Response not a string | `llm_error` |
| No JSON found | `invalid_action` |
| Invalid JSON | `invalid_action` |
| Missing/wrong action type | `invalid_action` |
| Action validation fails (range, cooldown, LoS) | `invalid_action` |

The `wasInvalid` flag in `turnResolve` events is `true` for any wait reason other than `'intentional'`.

## Unit Memory System

Units accumulate memories across matches, stored in-memory and keyed by unit slot ID.

### Storage (`src/lib/server/memory/unitMemory.ts`)

- **Max entries:** 10 per unit slot
- **Max characters:** 2000 total across all entries
- **Trimming:** Oldest entries are removed first when limits are exceeded (minimum 1 entry preserved)
- **Storage:** In-memory `Map<string, UnitMemoryEntry[]>` (not persisted to database during play)

### Memory Entry Format

```typescript
type UnitMemoryEntry = {
  matchId: string;
  round: number;
  event: string;      // e.g., 'death', 'victory'
  content: string;    // human-readable summary
  createdAt: string;  // ISO timestamp
};
```

### Death Reflections (`src/lib/server/memory/deathReflection.ts`)

Generated after each match ends:

- **Dead units** get a death reflection:
  ```
  Died in round 5. Killed by archer (enemy). Position at death: [15,12]. Match result: team lost.
  ```
- **Surviving units** get a victory/survival note:
  ```
  Survived match with 75% HP (60/80). Final position: [20,14]. Match result: team won.
  ```

### Memory in Prompts

When building the user prompt, the last 10 memory entries are included as:
```
[death] Died in round 5. Killed by archer (enemy). Position at death: [15,12]. Match result: team lost.
[victory] Survived match with 75% HP (60/80). Final position: [20,14]. Match result: team won.
```

## Default Prompts

Each unit class has a default behavioral prompt used when no custom prompt is written (`src/lib/utils/defaultPrompts.ts`):

- **Warrior** — push toward tower, DEFEND fragile allies, absorb damage, target scouts/archers
- **Lancer** — PIERCE fragile targets, threaten tower from behind, avoid warrior 1v1s
- **Archer** — stay at max range, seek elevation, RAIN on clusters, focus lowest HP
- **Monk** — stay behind frontline, heal most damaged ally, attack only when no healing needed
- **Scout** — flank using speed, REVEAL when vision is low, use bushes, harass archers/monks
