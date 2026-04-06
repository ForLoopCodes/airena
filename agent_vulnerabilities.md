# eval-arena Agent AI Vulnerability Deep-Dive

> **Scope**: This document covers ONLY issues that affect how AI agents think, decide, and act.
> Game mechanics (map size, vision range, unit stats) are intentionally left unchanged.
> Each issue includes: Problem Statement, Root Cause Analysis, Impact on Agent Behavior,
> Detailed Implementation Plan, Files to Modify, Pseudocode, and Expected Outcome.

---
---
---

## Issue #1: Zero Inter-Unit Communication — No Teamwork System

**Priority**: CRITICAL
**Impact**: 10/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)
**Related Files**: [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts), [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts)

---

### Problem Statement

Every unit in eval-arena makes its LLM decision in **complete isolation**. When the game engine
processes a round, it iterates through units in turn order and calls [resolveTurn()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts#34-194) for each one
independently. The prompt sent to each unit contains `visible_allies` with basic position/HP data,
but there is absolutely no mechanism for units to share:

- What action they **plan** to take this turn
- What action they **took** last turn (beyond the generic `recentEvents` log)
- What **role** they're filling (tank, flanker, support)
- What **target** they're prioritizing
- What **area of the map** they're responsible for

This means a team of 5 units behaves like 5 strangers who happen to be wearing the same jersey.
They don't coordinate, they don't combo, they don't protect each other intentionally.

### Root Cause Analysis

In [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts), the [resolveTurn()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts#34-194) function (line 43) processes ONE unit at a time:

```typescript
export async function resolveTurn(
    unitId: string,
    state: GameState,
    prompts: Map<string, string>,
    actionProvider?: ActionProvider
): Promise<TurnResult> {
```

Each call builds its own LLM messages via [buildMessages()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#216-227) in [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) (line 216).
The [buildUserPrompt()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#91-195) function (line 91) constructs the game state JSON which includes
`visible_allies` — but this only contains `{id, class, hp, position}`. There is no field
for ally intentions, ally previous actions, or team-level strategy.

In [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts), the main turn loop (line 90) processes units sequentially:

```typescript
for (const unitId of roundTurnOrder) {
    const turnResult = await resolveTurn(unitId, state, prompts, actionProvider);
```

Units that act later in the turn order don't even know what earlier units did THIS round
(only what happened LAST round via `recentEvents`).

### Impact on Agent Behavior

- **Duplicate targeting**: Multiple units attack the same enemy instead of spreading damage
- **No protection formations**: Warriors don't know to DEFEND the monk; they act independently
- **No combo plays**: Scout doesn't REVEAL before the archer uses RAIN — they just coincidentally
  might both do useful things in the same round
- **Conflicting movement**: Two allies might try to move toward the same chokepoint, blocking
  each other's paths
- **No focus fire**: Instead of all 5 units focusing one enemy to eliminate them quickly,
  damage is spread randomly across multiple targets

### Detailed Implementation Plan

#### Step 1: Create a Team Intent System

Create a new file `src/lib/server/engine/teamIntent.ts` that manages a shared intent buffer
per team. Before the LLM call for each unit, populate this buffer with what earlier units
in the turn order have already decided.

```typescript
// src/lib/server/engine/teamIntent.ts

export type UnitIntent = {
    readonly unitId: string;
    readonly unitClass: string;
    readonly action: string;        // 'move' | 'attack' | 'ability' | 'wait'
    readonly targetDescription: string; // human-readable: "attacking b_archer_0" or "moving toward enemy tower"
    readonly position: Position;    // unit's position AFTER their action
};

export type TeamIntentBuffer = {
    resolvedIntents: UnitIntent[];  // what earlier units actually did this round
    teamObjective: string;          // derived from player prompt or auto-generated
};

export function createTeamIntentBuffer(): TeamIntentBuffer {
    return { resolvedIntents: [], teamObjective: '' };
}

export function addResolvedIntent(buffer: TeamIntentBuffer, intent: UnitIntent): void {
    buffer.resolvedIntents.push(intent);
}

export function formatIntentsForPrompt(buffer: TeamIntentBuffer): string {
    if (buffer.resolvedIntents.length === 0) {
        return 'No allies have acted yet this round.';
    }
    return buffer.resolvedIntents
        .map(i => `- ${i.unitId} (${i.unitClass}): ${i.targetDescription} → now at [${i.position}]`)
        .join('\n');
}
```

#### Step 2: Modify the Game Engine Loop

In [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts), create a `TeamIntentBuffer` at the start of each round and pass it
through [resolveTurn()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts#34-194). After each unit acts, record their intent.

```typescript
// In gameEngine.ts runMatch(), inside the round loop:
const intentBufferA = createTeamIntentBuffer();
const intentBufferB = createTeamIntentBuffer();

for (const unitId of roundTurnOrder) {
    const unit = state.units.get(unitId);
    if (!unit || !unit.alive) continue;

    const intentBuffer = unit.team === 'A' ? intentBufferA : intentBufferB;
    const turnResult = await resolveTurn(unitId, state, prompts, actionProvider, intentBuffer);

    // Record what this unit actually did
    addResolvedIntent(intentBuffer, {
        unitId: unit.id,
        unitClass: unit.unitClass,
        action: turnResult.turnResolve.action.kind,
        targetDescription: describeAction(turnResult.turnResolve.action),
        position: unit.position
    });
}
```

#### Step 3: Inject Team Intents into the Prompt

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts), modify [buildUserPrompt()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#91-195) to include the formatted intents:

```typescript
prompt += `\n\nTEAM ACTIONS THIS ROUND (already resolved):
---
${formatIntentsForPrompt(intentBuffer)}
---
Coordinate your action with what your allies have already done.`;
```

### Files to Modify

| File | Change |
|------|--------|
| `src/lib/server/engine/teamIntent.ts` | **[NEW]** Team intent buffer system |
| [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) | Create buffers per round, pass to [resolveTurn](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts#34-194), record intents |
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Accept `TeamIntentBuffer` parameter, pass to [buildMessages](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#216-227) |
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `TEAM ACTIONS THIS ROUND` section to user prompt |

### Expected Outcome

- Units that act later in the turn order know exactly what their allies already did
- A monk seeing "warrior is defending archer" can choose to heal the warrior instead
- An archer seeing "scout used REVEAL" knows all enemies are visible and can RAIN optimally
- Units naturally avoid duplicate targeting because they see "ally already attacked b_lancer_0"

---
---
---

## Issue #2: No Strategic Objective Guidance in the Prompt

**Priority**: CRITICAL
**Impact**: 10/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)
**Related Files**: [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts)

---

### Problem Statement

The system prompt tells each unit "Your team's objective is to destroy the enemy tower" — and
that's it. There is zero spatial reasoning assistance. The unit receives raw coordinates like
`you: {position: [4, 29]}` and `enemy_tower: {position: [28, 3]}` but the LLM is expected
to independently compute:

- How far away the tower is
- What direction to move
- How many turns of movement it will take to reach the tower
- Whether it should take a direct path or flank
- Whether enemies are between it and the tower

LLMs are fundamentally incapable of reliable coordinate arithmetic at this scale.
A position like [4, 29] vs [28, 3] requires computing sqrt((28-4)² + (3-29)²) = sqrt(576+676) ≈ 35.4 tiles.
No LLM will do this correctly and consistently.

### Root Cause Analysis

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) [buildSystemMessage()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#6-61) (line 6), the system prompt contains:

```typescript
return `You are a unit in EVAL.BET ARENA, a tactical combat game.
Your team's objective is to destroy the enemy tower.
```

And in [buildUserPrompt()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#91-195) (lines 140-146), the tower info is pure data:

```typescript
enemy_tower: {
    position: enemyTower.position,
    hp: enemyTower.hp
},
```

There's no computed field like `distance_to_enemy_tower`, `direction_to_enemy_tower`,
`estimated_turns_to_reach_tower`, or `obstacles_between_you_and_tower`.

The unit sees its position and the tower position as raw numbers. It must mentally
calculate euclidean geometry, pathfinding, and terrain avoidance — skills that even
the best LLMs fail at regularly.

### Impact on Agent Behavior

- **Random movement directions**: Units move in seemingly random directions because
  they can't compute the correct vector toward the tower
- **Inability to converge**: Units spread out instead of pushing toward the objective
  because each one independently fails at the same coordinate math differently
- **Wasted movement**: Units oscillate between tiles or take wildly suboptimal paths
  because the LLM guesses at coordinates
- **No urgency sensing**: In round 8 of 10, the unit doesn't realize "I need 5 more
  turns of movement but only have 2 rounds left — I should sprint, not fight"

### Detailed Implementation Plan

#### Step 1: Compute Spatial Guidance in the Prompt Builder

Add a helper function that pre-computes spatial facts and injects them as plain English.

```typescript
// In promptBuilder.ts, new function:

function computeSpatialGuidance(
    unit: MutableUnit,
    state: GameState
): string {
    const enemyTeam = oppositeTeam(unit.team);
    const enemyTowerPos = enemyTeam === 'A' ? state.map.towerA : state.map.towerB;
    const friendlyTowerPos = unit.team === 'A' ? state.map.towerA : state.map.towerB;

    // Distance calculations
    const distToEnemyTower = euclideanDistance(unit.position, enemyTowerPos);
    const distToFriendlyTower = euclideanDistance(unit.position, friendlyTowerPos);
    const turnsToReachTower = Math.ceil(distToEnemyTower / unit.moveSpeed);
    const roundsRemaining = MAX_ROUNDS - state.round;

    // Direction calculation
    const dx = enemyTowerPos[0] - unit.position[0];
    const dy = enemyTowerPos[1] - unit.position[1];
    const direction = computeCardinalDirection(dx, dy);

    // Can we reach the tower in time?
    const canReachInTime = turnsToReachTower <= roundsRemaining;

    // Are we in attack range of the enemy tower?
    const inTowerRange = tileRange(unit.position, enemyTowerPos) <= unit.attackRange;

    // Nearest enemy
    const visibleEnemies = getVisibleEnemies(unit.team, state);
    let nearestEnemy = '';
    let nearestEnemyDist = Infinity;
    for (const e of visibleEnemies) {
        const d = euclideanDistance(unit.position, e.position);
        if (d < nearestEnemyDist) {
            nearestEnemyDist = d;
            nearestEnemy = `${e.id} (${e.unitClass}, ${e.hp} HP) at [${e.position}], ${Math.round(d)} tiles away`;
        }
    }

    let guidance = `SPATIAL AWARENESS:
- Enemy tower is ${Math.round(distToEnemyTower)} tiles away to the ${direction}
- You need approximately ${turnsToReachTower} turns of movement to reach it
- ${roundsRemaining} rounds remaining in the match
- ${canReachInTime ? 'You CAN reach the tower in time' : 'WARNING: You may NOT reach the tower in time — consider attacking enemies instead'}
- ${inTowerRange ? '*** YOU ARE IN ATTACK RANGE OF THE ENEMY TOWER ***' : 'You are NOT in attack range of the enemy tower'}
- Friendly tower is ${Math.round(distToFriendlyTower)} tiles away`;

    if (nearestEnemy) {
        guidance += `\n- Nearest visible enemy: ${nearestEnemy}`;
    } else {
        guidance += `\n- No enemies currently visible — move toward the enemy tower`;
    }

    return guidance;
}

function computeCardinalDirection(dx: number, dy: number): string {
    // dy is inverted (positive = south in grid coordinates)
    const angle = Math.atan2(-dy, dx) * (180 / Math.PI);
    if (angle >= -22.5 && angle < 22.5) return 'EAST';
    if (angle >= 22.5 && angle < 67.5) return 'NORTHEAST';
    if (angle >= 67.5 && angle < 112.5) return 'NORTH';
    if (angle >= 112.5 && angle < 157.5) return 'NORTHWEST';
    if (angle >= 157.5 || angle < -157.5) return 'WEST';
    if (angle >= -157.5 && angle < -112.5) return 'SOUTHWEST';
    if (angle >= -112.5 && angle < -67.5) return 'SOUTH';
    return 'SOUTHEAST';
}
```

#### Step 2: Inject Guidance into the User Prompt

```typescript
// In buildUserPrompt(), before the CURRENT GAME STATE:
prompt += `\n\n${computeSpatialGuidance(unit, state)}`;
```

#### Step 3: Add a "Suggested Move Toward Tower" Coordinate

Pre-compute the next tile the unit should move to if heading toward the tower:

```typescript
// Compute a suggested waypoint — the closest reachable tile toward the tower
const pathToTower = findPath(unit.position, enemyTowerPos, state, unit, unit.moveSpeed);
if (pathToTower.path.length > 0) {
    const suggestedMove = pathToTower.path[pathToTower.path.length - 1];
    guidance += `\n- Suggested move toward tower: [${suggestedMove[0]}, ${suggestedMove[1]}]`;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `computeSpatialGuidance()`, inject into user prompt |

### Expected Outcome

- Units reliably move toward the enemy tower instead of wandering randomly
- Units understand urgency in late rounds and prioritize accordingly
- Units can assess whether fighting enemies or pushing tower is more valuable
- Directional guidance ("tower is NORTHEAST") eliminates coordinate math failures
- Suggested waypoints give the LLM a concrete [x,y] to use in move actions

---
---
---

## Issue #3: No Retry on LLM Parse Failure — Units Skip Their Turn

**Priority**: CRITICAL
**Impact**: 9/10
**Primary File**: [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts)
**Related Files**: [src/lib/server/llm/responseParser.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/responseParser.ts), [src/lib/server/llm/openrouter.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/openrouter.ts)

---

### Problem Statement

When the LLM returns a response that cannot be parsed into a valid JSON action, the unit's
turn is immediately set to `{kind: 'wait', reason: 'invalid_action'}`. There is NO retry
mechanism. The unit simply loses its entire turn because the LLM produced slightly malformed
output.

This is devastating because:
- LLMs frequently produce markdown-wrapped JSON, trailing commas, extra text, or other
  formatting issues that the parser can't handle
- A single lost turn in a 10-round match means 10% of a unit's actions are wasted
- If this happens to multiple units across multiple rounds, an entire team can be
  functionally paralyzed

The README mentions "retries up to 2 times with a simplified prompt" but this is NOT
implemented in the actual code.

### Root Cause Analysis

In [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) lines 105-119:

```typescript
// Parse response
const parseResult = parseResponse(llmResult.response);
thinkingContent = parseResult.thinking ?? undefined;
if (!parseResult.ok) {
    resolvedAction = { kind: 'wait', reason: 'invalid_action' } satisfies ResolvedWait;
} else {
    // Validate action
    const validation = validateAction(unit, parseResult.action, state);
    if (!validation.valid) {
        resolvedAction = { kind: 'wait', reason: 'invalid_action' } satisfies ResolvedWait;
    } else {
        // Execute valid action
        resolvedAction = executeAction(unit, parseResult.action, state);
    }
}
```

When `parseResult.ok === false`, execution immediately falls through to creating a wait
action. There is no second attempt with a simplified prompt, no retry with the error message
appended, nothing.

The [responseParser.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/responseParser.ts) does a good job of trying multiple extraction strategies (direct
parse, markdown code block extraction, brace-matching), but if ALL of those fail, the
response is simply discarded.

### Impact on Agent Behavior

- **Wasted turns**: Units stand idle when they could have acted, sometimes for multiple
  consecutive rounds
- **Momentum loss**: A unit that was pushing toward the tower gets "stuck" for a turn,
  allowing enemies to reposition
- **Unpredictable behavior**: From the spectator's perspective, units randomly "freeze"
  with no explanation
- **Model-dependent severity**: Cheaper/smaller LLMs produce parse failures more often,
  making budget models nearly unusable

### Detailed Implementation Plan

#### Step 1: Add a Retry Loop with Error Feedback

Modify [resolveTurn()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts#34-194) to attempt up to 2 retries when parse or validation fails.
Each retry appends the error message to the prompt so the LLM can correct itself.

```typescript
// In turnResolver.ts, replace the single-attempt block with:

const MAX_RETRIES = 2;
let attempts = 0;
let lastError = '';

while (attempts <= MAX_RETRIES) {
    const messages = buildMessages(unit, state, playerPrompt, memory);

    // On retry, append the error to the user message
    if (attempts > 0 && lastError) {
        messages.push({
            role: 'user',
            content: `Your previous response was invalid: ${lastError}\nPlease try again. Output ONLY valid JSON on its own line.`
        });
    }

    const llmResult = await callOpenRouter(apiKey, messages, config);
    responseTimeMs += llmResult.responseTimeMs;

    if ('error' in llmResult) {
        lastError = `LLM call failed: ${llmResult.error}`;
        attempts++;
        continue;
    }

    rawLlmResponse = llmResult.response;
    tokensUsed += llmResult.tokensUsed;

    const parseResult = parseResponse(llmResult.response);
    thinkingContent = parseResult.thinking ?? undefined;

    if (!parseResult.ok) {
        lastError = `Parse error: ${parseResult.reason}`;
        attempts++;
        continue;
    }

    const validation = validateAction(unit, parseResult.action, state);
    if (!validation.valid) {
        lastError = `Invalid action: ${validation.reason}`;
        attempts++;
        continue;
    }

    // Success!
    resolvedAction = executeAction(unit, parseResult.action, state);
    break;
}

// If all retries exhausted, fall back to wait
if (!resolvedAction) {
    resolvedAction = { kind: 'wait', reason: 'invalid_action' } satisfies ResolvedWait;
}
```

#### Step 2: Use a Simplified Prompt on Retry

On the second retry, use a drastically simplified prompt that just asks for a basic action:

```typescript
if (attempts === MAX_RETRIES) {
    // Final attempt: ultra-simple prompt
    const simpleMessages = [{
        role: 'system' as const,
        content: `You are unit ${unit.id} (${unit.unitClass}) at position [${unit.position}]. Output ONE JSON action. Example: {"action": "move", "target": [${enemyTowerPos[0]}, ${enemyTowerPos[1]}]}`
    }, {
        role: 'user' as const,
        content: `Choose: move, attack, or wait. Output only JSON.`
    }];
    // ... call with simpleMessages
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Add retry loop with error feedback, simplified fallback |
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `buildSimplifiedMessage()` for retry attempts |

### Expected Outcome

- Parse failure rate drops from ~15-30% (model dependent) to near 0%
- Units almost never waste a turn due to LLM formatting issues
- Error feedback teaches the LLM mid-conversation what went wrong
- Cheaper models become viable because retries compensate for their formatting weaknesses
- Overall match quality improves dramatically because more actual actions are taken

---
---
---

## Issue #4: No Retry on Action Validation Failure

**Priority**: CRITICAL
**Impact**: 9/10
**Primary File**: [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts)
**Related Files**: [src/lib/server/engine/actionValidator.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/actionValidator.ts)

---

### Problem Statement

This is closely related to Issue #3 but covers a different failure mode. When the LLM
produces valid JSON with a valid action structure, but the action itself is ILLEGAL
(e.g., attacking a target out of range, moving to an occupied tile, using an ability on
cooldown), the unit's turn is silently wasted.

The validator in [actionValidator.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/actionValidator.ts) computes detailed reason strings like
`"Target out of range (distance: 8, range: 4)"` — but these reasons are NEVER
communicated back to the LLM. The unit simply waits, and next round it might
make the exact same mistake again.

### Root Cause Analysis

In [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) lines 112-114:

```typescript
const validation = validateAction(unit, parseResult.action, state);
if (!validation.valid) {
    resolvedAction = { kind: 'wait', reason: 'invalid_action' } satisfies ResolvedWait;
}
```

The `validation.reason` string (which contains extremely useful information like
"Target out of range (distance: 8, range: 4)") is computed but immediately discarded.
It's never logged, never sent back to the LLM, and never stored in the event log.

In [actionValidator.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/actionValidator.ts), the validation functions produce rich diagnostic information:

```typescript
// Line 110:
return { valid: false, reason: `Target out of range (distance: ${dist}, range: ${range})` };
// Line 88:
return { valid: false, reason: 'No line of sight to enemy tower' };
// Line 176:
return { valid: false, reason: `PIERCE on cooldown (${cooldown} rounds remaining)` };
```

All of this valuable information is thrown away.

### Impact on Agent Behavior

- **Repeated mistakes**: A unit tries to attack an out-of-range enemy, fails silently,
  and tries the exact same invalid attack next round
- **Cooldown ignorance**: Units attempt to use abilities on cooldown every single round
  until the cooldown expires, wasting turns each time
- **Range miscalculation**: LLMs are bad at distance estimation; without feedback, they
  never learn that a target is too far away
- **Cumulative waste**: If a unit makes the same invalid action for 3 consecutive rounds,
  that's 30% of the match wasted on one mistake

### Detailed Implementation Plan

This is solved by the retry loop described in Issue #3. The key addition for this
specific issue is ensuring the validation reason is included in the retry message:

```typescript
const validation = validateAction(unit, parseResult.action, state);
if (!validation.valid) {
    lastError = `Your action was illegal: ${validation.reason}. Choose a different action.`;
    attempts++;
    continue;
}
```

Additionally, store the validation failure in the event log so it appears in
`recentEvents` for the next round:

```typescript
// After all retries exhausted, if the last failure was validation:
if (lastValidationReason) {
    roundEventLog.push(`${unitId} attempted invalid action: ${lastValidationReason}`);
}
```

And modify [storeRecentEvents()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts#324-337) in [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) to include validation failures
so the unit sees "last round, your attack on b_archer_0 failed because it was out of range."

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Include validation reason in retry loop |
| [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) | Store validation failures in `roundEventLog` |

### Expected Outcome

- Units stop repeating the same invalid action turn after turn
- Validation feedback teaches the LLM about range, cooldowns, and line of sight
- The retry mechanism (from Issue #3) gives the unit a second chance with explicit
  instructions about what went wrong
- Overall action validity rate rises from ~70-80% to ~95%+

---
---
---

## Issue #5: No Heuristic/Rule-Based Fallback When LLM Fails

**Priority**: HIGH
**Impact**: 8/10
**Primary File**: [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts)
**Related Files**: [src/lib/server/engine/movementResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/movementResolver.ts), [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts)

---

### Problem Statement

When the LLM call fails entirely (timeout, API error, rate limit), or when all retries
are exhausted and no valid action was produced, the unit does absolutely nothing. It waits.
In a fast-paced 10-round match, a single wasted turn can mean the difference between
reaching the enemy tower or not.

A simple heuristic fallback — even something as basic as "move toward the nearest enemy"
or "move toward the enemy tower" — would be infinitely better than doing nothing. Real
strategy games always have fallback AI; no commercial game would have a unit stand
idle because the "brain" had a hiccup.

### Root Cause Analysis

In [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) lines 97-100:

```typescript
if ('error' in llmResult) {
    const reason = llmResult.error === 'timeout' ? 'llm_timeout' : 'llm_error';
    resolvedAction = { kind: 'wait', reason } satisfies ResolvedWait;
}
```

And after the (non-existent) retry loop, the final fallback is also just wait.
There's no `computeFallbackAction()` function, no heuristic engine, nothing.

### Impact on Agent Behavior

- **Dead turns on API issues**: If OpenRouter has a hiccup, every unit on both teams
  stands still for an entire round
- **Timeout cascade**: If the LLM is slow, `DEFAULT_TURN_TIMEOUT_MS = 10000` (10 seconds)
  still means the unit waits. With 10 units per round, a slow model can cause the match
  to drag out with many idle turns
- **Model unavailability**: If a player picks a model that's temporarily down on
  OpenRouter, ALL their units are paralyzed for the entire match

### Detailed Implementation Plan

#### Step 1: Create a Heuristic Action Engine

Create `src/lib/server/engine/heuristicFallback.ts`:

```typescript
import type { GameState, MutableUnit, UnitAction, Position } from '$lib/types/game.js';
import { oppositeTeam, euclideanDistance, tileRange } from '$lib/types/game.js';
import { getVisibleEnemies } from './fogOfWar.js';
import { findPath, getEffectiveMoveSpeed } from './movementResolver.js';

export function computeFallbackAction(unit: MutableUnit, state: GameState): UnitAction {
    const enemyTeam = oppositeTeam(unit.team);
    const enemyTowerPos = enemyTeam === 'A' ? state.map.towerA : state.map.towerB;

    // Priority 1: If in attack range of enemy tower, attack it
    if (tileRange(unit.position, enemyTowerPos) <= unit.attackRange) {
        return { action: 'attack', target: 'enemy_tower' };
    }

    // Priority 2: If an enemy is in attack range, attack the weakest one
    const visibleEnemies = getVisibleEnemies(unit.team, state);
    const inRangeEnemies = visibleEnemies.filter(
        e => tileRange(unit.position, e.position) <= unit.attackRange
    );
    if (inRangeEnemies.length > 0) {
        const weakest = inRangeEnemies.reduce((a, b) => a.hp < b.hp ? a : b);
        return { action: 'attack', target: weakest.id };
    }

    // Priority 3: If monk and ally is hurt, try to heal
    if (unit.unitClass === 'monk') {
        const cooldown = state.cooldowns.get(unit.id) ?? 0;
        if (cooldown === 0) {
            const hurtAlly = [...state.units.values()]
                .filter(u => u.team === unit.team && u.alive && u.id !== unit.id && u.hp < u.maxHp)
                .filter(u => euclideanDistance(unit.position, u.position) <= 2)
                .sort((a, b) => a.hp - b.hp)[0];
            if (hurtAlly) {
                return { action: 'ability', target: hurtAlly.id };
            }
        }
    }

    // Priority 4: If enemies are visible, move toward the nearest one
    if (visibleEnemies.length > 0) {
        const nearest = visibleEnemies.reduce((a, b) =>
            euclideanDistance(unit.position, a.position) < euclideanDistance(unit.position, b.position) ? a : b
        );
        return { action: 'move', target: nearest.position };
    }

    // Priority 5: Move toward enemy tower
    return { action: 'move', target: enemyTowerPos };
}
```

#### Step 2: Use Fallback in turnResolver.ts

Replace the wait fallback with the heuristic:

```typescript
if ('error' in llmResult) {
    // LLM failed — use heuristic fallback instead of waiting
    const fallbackAction = computeFallbackAction(unit, state);
    const validation = validateAction(unit, fallbackAction, state);
    if (validation.valid) {
        resolvedAction = executeAction(unit, fallbackAction, state);
    } else {
        // Even the heuristic produced an invalid action — truly wait
        resolvedAction = { kind: 'wait', reason: 'llm_timeout' } satisfies ResolvedWait;
    }
}
```

Also use the heuristic as the final fallback after all retries are exhausted.

### Files to Modify

| File | Change |
|------|--------|
| `src/lib/server/engine/heuristicFallback.ts` | **[NEW]** Priority-based fallback action system |
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Use heuristic fallback instead of wait on LLM failure |

### Expected Outcome

- Units NEVER stand idle — they always do something reasonable
- LLM failures become invisible to the spectator because the fallback is sensible
- Match pace improves because there are no "dead" turns
- Budget models become more viable because their failures are gracefully handled
- Single lost turns drop from ~15-30% to ~0%

---
---
---

## Issue #6: Player Prompt Defaults to Empty String

**Priority**: HIGH
**Impact**: 8/10
**Primary File**: [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts)
**Related Files**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

In [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) line 86:

```typescript
const playerPrompt = prompts.get(unitId) ?? '';
```

If no player prompt is set for a unit, the LLM receives this in its prompt:

```
YOUR COMMANDER'S INSTRUCTIONS:
---

---
```

An empty commander instruction section. The system prompt says "destroy the enemy tower"
but with no strategic guidance, the LLM has to invent strategy from scratch every turn.
Different LLMs will invent different (often poor) strategies, leading to the chaotic
random behavior observed.

### Root Cause Analysis

The prompt system was designed for a mode where players write custom strategy prompts
for each unit. But when no prompt is provided (which appears to be the common case
during development and testing), units receive zero strategic guidance beyond the
generic system message.

The `YOUR COMMANDER'S INSTRUCTIONS` section in [buildUserPrompt()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#91-195) (line 168) is the
primary mechanism for telling units HOW to play. When it's empty, units are rudderless.

### Impact on Agent Behavior

- **Directionless behavior**: Without a strategy prompt, units make ad-hoc decisions
  that change wildly turn to turn
- **No role specialization**: A warrior with no prompt might try to play like an archer,
  running away instead of tanking
- **Class-inappropriate tactics**: A monk might attack instead of heal because no one
  told it to prioritize healing
- **Inconsistent across models**: GPT-4 might generate decent default behavior, but
  smaller models produce nonsense

### Detailed Implementation Plan

#### Step 1: Create Default Strategy Prompts Per Class

```typescript
// In promptBuilder.ts, new function:

function getDefaultPrompt(unitClass: string): string {
    switch (unitClass) {
        case 'warrior':
            return `You are the team's frontline tank. Your priorities:
1. Move toward enemies to engage them in melee combat
2. Use DEFEND on allies who are being targeted, especially low-HP allies
3. Position between enemies and your team's squishier units (archer, monk)
4. Attack enemies in range, prioritizing low-HP targets for kills
5. If no enemies are visible, advance toward the enemy tower`;

        case 'lancer':
            return `You are an aggressive melee striker. Your priorities:
1. Look for opportunities to PIERCE through enemies for 30 damage
2. Target low-HP enemies you can finish off in one hit
3. Avoid getting surrounded — use PIERCE to dash through and reposition
4. Push toward the enemy tower when the path is clear
5. Don't overextend alone — stay within healing range of your monk if possible`;

        case 'archer':
            return `You are a ranged damage dealer. Your priorities:
1. Stay at maximum range from enemies — never let melee units reach you
2. Use RAIN on clusters of enemies (2+ in the radius) for area damage
3. Seek elevation tiles for +1 attack range (HIGH GROUND passive)
4. Focus fire on the same target your allies are attacking
5. Attack the enemy tower when in range and no immediate threats`;

        case 'monk':
            return `You are the team's healer and support. Your priorities:
1. Stay behind your frontline (warrior/lancer) — your HP is low
2. HEAL the ally with the lowest HP percentage whenever HEAL is available
3. Never move away from your team — stay within 2 tiles of at least one ally
4. Only attack enemies if no allies need healing and an enemy is in range
5. Your survival is critical — if you die, the team loses sustain`;

        case 'scout':
            return `You are a fast reconnaissance and disruption unit. Your priorities:
1. Use your high movement speed to explore ahead of the team
2. Use REVEAL when your team has no visibility on enemies
3. Stay in bushes when possible for BUSH RUNNER bonus movement
4. Harass isolated enemies but retreat before taking too much damage
5. Your survival matters — use your speed to escape, don't fight to the death`;

        default:
            return 'Advance toward the enemy tower and attack enemies in range.';
    }
}
```

#### Step 2: Use Default When Player Prompt Is Empty

```typescript
// In turnResolver.ts, replace line 86:
const playerPrompt = prompts.get(unitId) || getDefaultPrompt(unit.unitClass);
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `getDefaultPrompt()` with class-specific strategies |
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Fall back to default prompt when player prompt is empty |

### Expected Outcome

- Every unit always has strategic guidance, even if the player didn't write a prompt
- Class-appropriate behavior: warriors tank, monks heal, archers stay back
- Consistent behavior across different LLM models because the strategy is explicit
- A massive improvement in perceived "intelligence" of agents with minimal code change
- Players can still override with custom prompts that replace the defaults

---
---
---

## Issue #7: No Pathfinding Hints or Directional Guidance

**Priority**: HIGH
**Impact**: 8/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)
**Related Files**: [src/lib/server/engine/movementResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/movementResolver.ts)

---

### Problem Statement

When a unit needs to move, the LLM must provide an exact `[x, y]` coordinate as the
move target. But the prompt gives the unit NO help figuring out WHICH coordinate to
pick. The unit sees its own position and a list of visible terrain, but cannot:

- Calculate the optimal path through terrain
- Identify which tiles are reachable this turn
- Know which tiles are blocked by rocks/trees outside its vision
- Determine the best intermediate waypoint toward a distant target

The A* pathfinding engine in [movementResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/movementResolver.ts) is excellent — but the LLM never
benefits from it. The pathfinding runs AFTER the LLM picks a target coordinate. If the
LLM picks a bad coordinate (blocked by rocks, occupied, out of bounds), the action
fails validation and the turn is wasted.

### Root Cause Analysis

The movement system works like this:
1. LLM outputs `{"action": "move", "target": [x, y]}`
2. [actionValidator.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/actionValidator.ts) checks if [x, y] is in bounds and not a rock/tree/occupied
3. [actionExecutor.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/actionExecutor.ts) calls [findPath()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/movementResolver.ts#14-68) to compute the A* path and truncates to move speed
4. Unit moves along the truncated path

The problem is step 1: the LLM picks [x, y] blindly. If it picks the enemy tower
at [28, 3] but there's a wall of rocks between, the pathfinder WILL find a way around —
but only if the target coordinate itself is valid. If the LLM picks a rock tile as the
target, validation fails immediately.

Even worse, the LLM doesn't know which tiles are reachable in one turn of movement.
It might pick a tile 20 squares away, not realizing it can only move 4 tiles per turn.
The pathfinder will truncate the path, but the LLM's reasoning will be wrong.

### Detailed Implementation Plan

#### Step 1: Compute Reachable Tiles and Inject Into Prompt

```typescript
// In promptBuilder.ts, new function:

function computeMovementOptions(unit: MutableUnit, state: GameState): string {
    const moveSpeed = getEffectiveMoveSpeed(unit, state);
    const enemyTeam = oppositeTeam(unit.team);
    const enemyTowerPos = enemyTeam === 'A' ? state.map.towerA : state.map.towerB;

    // Compute the best tile to move toward the enemy tower
    const pathToTower = findPath(unit.position, enemyTowerPos, state, unit, moveSpeed);
    const towerWaypoint = pathToTower.path.length > 0
        ? pathToTower.path[pathToTower.path.length - 1]
        : null;

    // Compute approach paths to visible enemies
    const visibleEnemies = buildUnitVisibleState(unit, state).visibleEnemies;
    const enemyApproaches: string[] = [];
    for (const enemy of visibleEnemies.slice(0, 3)) {
        const pathToEnemy = findPath(unit.position, enemy.position, state, unit, moveSpeed);
        if (pathToEnemy.path.length > 0) {
            const waypoint = pathToEnemy.path[pathToEnemy.path.length - 1];
            const turnsToReach = Math.ceil(
                euclideanDistance(unit.position, enemy.position) / moveSpeed
            );
            enemyApproaches.push(
                `  To reach ${enemy.id} (${enemy.unitClass}): move to [${waypoint[0]}, ${waypoint[1]}] (~${turnsToReach} turns)`
            );
        }
    }

    let options = `MOVEMENT OPTIONS (you can move up to ${moveSpeed} tiles this turn):`;
    if (towerWaypoint) {
        options += `\n  Toward enemy tower: move to [${towerWaypoint[0]}, ${towerWaypoint[1]}]`;
    }
    if (enemyApproaches.length > 0) {
        options += `\n  Toward enemies:\n${enemyApproaches.join('\n')}`;
    }
    options += `\n  (You can also move to any other valid tile within ${moveSpeed} tiles)`;

    return options;
}
```

#### Step 2: Inject Into the Prompt

```typescript
// In buildUserPrompt(), add after spatial guidance:
prompt += `\n\n${computeMovementOptions(unit, state)}`;
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `computeMovementOptions()`, inject into prompt |

### Expected Outcome

- Units stop picking invalid/unreachable tiles as move targets
- Move actions succeed on the first attempt instead of failing validation
- Units take optimal paths because the pathfinder pre-computes waypoints for them
- Dramatically reduced "random wandering" because the LLM has concrete tiles to choose
- The LLM can make STRATEGIC decisions (which target to approach) while the pathfinder
  handles the tactical routing

---
---
---

## Issue #8: No Concrete Action Suggestions / Valid Action Enumeration

**Priority**: HIGH
**Impact**: 7/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)
**Related Files**: [src/lib/server/engine/actionValidator.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/actionValidator.ts), [src/lib/server/engine/fogOfWar.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/fogOfWar.ts)

---

### Problem Statement

The prompt tells the LLM the FORMAT of actions (move, attack, ability, wait) but never
tells it WHICH specific actions are valid RIGHT NOW. The LLM must independently figure
out which enemies are in attack range, whether its ability is off cooldown, which allies
need healing, etc. — and then construct the correct JSON.

This is like giving someone a menu in a language they barely read and asking them to
order. Much better to say: "You can order: A) Pasta, B) Salad, or C) Soup."

### Root Cause Analysis

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts), the system message (lines 6-59) describes actions generically:

```
- MOVE: {"action": "move", "target": [x, y]}
- ATTACK: {"action": "attack", "target": "unit_id"}
- ABILITY: {"action": "ability", ...params}
- WAIT: {"action": "wait"}
```

But nowhere does the prompt say:
- "You can attack: b_archer_0 (range: 3, your range: 4 ✓) or b_lancer_0 (range: 1, your range: 4 ✓)"
- "Your ability RAIN is available (cooldown: 0) — target any tile within 4 tiles"
- "You CANNOT attack enemy_tower (distance: 25, your range: 4 ✗)"

The LLM must cross-reference its position, enemy positions, ranges, cooldowns, and
line-of-sight calculations to determine what's valid. This is exactly the kind of
systematic computation that LLMs are worst at.

### Detailed Implementation Plan

#### Step 1: Build a "Valid Actions" Summary

```typescript
// In promptBuilder.ts, new function:

function buildValidActionsSummary(
    unit: MutableUnit,
    state: GameState
): string {
    const actions: string[] = [];
    const enemyTeam = oppositeTeam(unit.team);
    const enemyTowerPos = enemyTeam === 'A' ? state.map.towerA : state.map.towerB;
    const range = getEffectiveAttackRange(unit, state);
    const cooldown = state.cooldowns.get(unit.id) ?? 0;

    // Check which enemies can be attacked
    const visState = buildUnitVisibleState(unit, state);
    const attackableEnemies: string[] = [];
    for (const enemy of visState.visibleEnemies) {
        const dist = tileRange(unit.position, enemy.position);
        if (dist <= range && (range <= 1 || hasLineOfSight(unit.position, enemy.position, state))) {
            attackableEnemies.push(
                `  attack "${enemy.id}" — ${enemy.unitClass}, ${enemy.hp}/${enemy.maxHp} HP, distance: ${dist}`
            );
        }
    }

    // Check tower attack
    const towerDist = tileRange(unit.position, enemyTowerPos);
    if (towerDist <= range) {
        const tower = enemyTeam === 'A' ? state.towers.A : state.towers.B;
        attackableEnemies.push(
            `  attack "enemy_tower" — ${tower.hp} HP remaining, distance: ${towerDist}`
        );
    }

    if (attackableEnemies.length > 0) {
        actions.push(`ATTACK targets in range:\n${attackableEnemies.join('\n')}`);
    } else {
        actions.push(`ATTACK: No targets in range (nearest enemy: ${findNearestEnemyDistance(unit, state)} tiles)`);
    }

    // Check ability availability
    const abilityStatus = cooldown > 0
        ? `ABILITY: On cooldown (${cooldown} rounds remaining)`
        : `ABILITY: Available! ${getAbilityTargetsDescription(unit, state)}`;
    actions.push(abilityStatus);

    // Always available
    actions.push('MOVE: Always available — see MOVEMENT OPTIONS above');
    actions.push('WAIT: Always available (do nothing)');

    return `YOUR VALID ACTIONS RIGHT NOW:\n${actions.join('\n')}`;
}
```

#### Step 2: Inject Into User Prompt

```typescript
prompt += `\n\n${buildValidActionsSummary(unit, state)}`;
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `buildValidActionsSummary()` and inject |

### Expected Outcome

- LLM knows exactly which actions will succeed before choosing
- Attack target selection becomes intelligent: picking the lowest-HP enemy in range
- Ability usage improves: units use abilities when available and skip when on cooldown
- Overall validation failure rate drops dramatically
- Decision quality improves because the LLM focuses on STRATEGY (which valid action is best)
  instead of COMPUTATION (which actions are even possible)

---
---
---

## Issue #9: Units Don't Know Ally Abilities or Cooldown States

**Priority**: HIGH
**Impact**: 7/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

The `visible_allies` section of the prompt only includes: `{id, class, hp, position}`.
Units have no idea about their allies' ability cooldowns, what abilities they have,
or what actions are available to those allies.

This makes team coordination impossible because:
- A warrior doesn't know the monk's HEAL is off cooldown and should stay within 2 tiles
- An archer doesn't know the scout's REVEAL is available and should wait before using RAIN
- A lancer doesn't know the warrior is DEFENDING a specific ally

### Root Cause Analysis

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) lines 148-153:

```typescript
visible_allies: visState.visibleAllies.map((a) => ({
    id: a.id,
    class: a.unitClass,
    hp: a.hp,
    position: a.position
})),
```

The [ClientUnit](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts#84-95) type includes `cooldownRemaining`, but it's stripped out when
building the prompt. The ally's ability name and state are never communicated.

### Impact on Agent Behavior

- **No synergy**: A warrior never intentionally positions to receive heals from the monk
- **Wasted reveals**: Scout uses REVEAL when nobody on the team can capitalize on it
- **No defensive coordination**: Nobody knows the warrior is defending them, so they
  don't play more aggressively to take advantage of the protection
- **Suboptimal positioning**: Archers don't know to stay near the monk for heals;
  monks don't know to follow the warrior

### Detailed Implementation Plan

```typescript
// In promptBuilder.ts, modify the visible_allies mapping:

visible_allies: visState.visibleAllies.map((a) => {
    const allyCooldown = state.cooldowns.get(a.id) ?? 0;
    const allyAbility = getAbilityName(a.unitClass);

    // Check if this ally is defending someone
    let defendingInfo = '';
    for (const [defendedId, warriorId] of state.activeDefends) {
        if (warriorId === a.id) {
            defendingInfo = `, currently DEFENDING ${defendedId}`;
        }
    }

    return {
        id: a.id,
        class: a.unitClass,
        hp: a.hp,
        max_hp: a.maxHp,
        position: a.position,
        ability: allyAbility,
        ability_cooldown: allyCooldown,
        ability_available: allyCooldown === 0,
        status: defendingInfo || undefined
    };
}),
```

And add a helper:

```typescript
function getAbilityName(unitClass: string): string {
    switch (unitClass) {
        case 'warrior': return 'DEFEND (redirect damage from ally)';
        case 'lancer': return 'PIERCE (dash + 30 damage)';
        case 'archer': return 'RAIN (AoE 10 damage)';
        case 'monk': return 'HEAL (restore 25 HP to ally)';
        case 'scout': return 'REVEAL (show all enemies)';
        default: return 'unknown';
    }
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Expand `visible_allies` with ability info, cooldowns, defend status |

### Expected Outcome

- Warriors intentionally position near monks to receive heals
- Monks prioritize healing allies who are being focused by enemies
- Scouts time REVEAL usage based on whether allies can capitalize (archer RAIN available)
- Teams develop emergent coordination through shared awareness of ally capabilities
- Defenders are aware they're protected and play accordingly (more aggressive positioning)

---
---
---

## Issue #10: No Intra-Match Memory — Units Forget Everything Between Rounds

**Priority**: HIGH
**Impact**: 7/10
**Primary File**: [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts)
**Related Files**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts), [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts)

---

### Problem Statement

Each round, a unit receives only `recentEvents` from the PREVIOUS round. There is no
accumulated battle memory within the current match. A unit that spotted an enemy at
position [15, 10] in round 2 has completely forgotten about it by round 4 if that
enemy is no longer visible.

The `unitMemory` system ([deathReflection.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/deathReflection.ts)) works ACROSS matches (storing death/victory
info between games), but within a single match, there is no persistent memory beyond
the one-round `recentEvents` window.

This means units have a memory span of exactly ONE ROUND. They're effectively goldfish.

### Root Cause Analysis

In [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) lines 329-335, [storeRecentEvents()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts#324-337) completely replaces the previous
round's events:

```typescript
function storeRecentEvents(state: GameState, roundEvents: string[]): void {
    state.recentEvents.clear();
    for (const unit of state.units.values()) {
        if (unit.alive) {
            state.recentEvents.set(unit.id, [...roundEvents]);
        }
    }
}
```

The `.clear()` call on line 330 wipes all prior events. There's no rolling window or
accumulation. And in [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) lines 186-189:

```typescript
const unitRecentEvents = state.recentEvents.get(unit.id);
if (unitRecentEvents && unitRecentEvents.length > 0) {
    prompt += `\n\nEVENTS FROM LAST ROUND:\n${unitRecentEvents.map((e) => `- ${e}`).join('\n')}`;
}
```

This only shows events from the LAST round — not rounds 1-through-current.

### Impact on Agent Behavior

- **Forgotten enemy positions**: A unit that saw enemies 2 rounds ago has zero recollection
- **No pattern recognition**: The unit can't notice "the enemy archer stays on the elevation
  tile every round" because it only remembers last round
- **No damage tracking**: A unit doesn't remember "I dealt 20 damage to b_warrior_0 last
  round, so it should be at ~60 HP" if the enemy moves out of vision
- **Wasted reconnaissance**: A scout that REVEALed enemies in round 3 — that information
  is gone by round 5, making the ability feel pointless

### Detailed Implementation Plan

#### Step 1: Add a Match-Level Memory Buffer to GameState

```typescript
// In types/game.ts, add to GameState:
matchMemory: Map<string, string[]>; // unitId → accumulated event history (entire match)
```

#### Step 2: Accumulate Events Instead of Replacing

```typescript
// Replace storeRecentEvents in gameEngine.ts:

function storeRecentEvents(state: GameState, roundEvents: string[], round: number): void {
    // Store as recentEvents for prompt (still just last round)
    state.recentEvents.clear();
    for (const unit of state.units.values()) {
        if (unit.alive) {
            state.recentEvents.set(unit.id, [...roundEvents]);
        }
    }

    // Also accumulate to match memory
    if (!state.matchMemory) {
        state.matchMemory = new Map();
    }
    for (const unit of state.units.values()) {
        if (unit.alive) {
            const existing = state.matchMemory.get(unit.id) ?? [];
            const roundHeader = `--- Round ${round} ---`;
            existing.push(roundHeader, ...roundEvents);

            // Keep only last 30 events to respect token budget
            while (existing.length > 30) {
                existing.shift();
            }
            state.matchMemory.set(unit.id, existing);
        }
    }
}
```

#### Step 3: Inject Match Memory Into the Prompt

```typescript
// In promptBuilder.ts buildUserPrompt(), add:

const matchMemory = state.matchMemory?.get(unit.id);
if (matchMemory && matchMemory.length > 0) {
    const memoryText = matchMemory.join('\n');
    prompt += `\n\nMATCH HISTORY (key events from earlier rounds):
---
${memoryText}
---`;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts) | Add `matchMemory` field to [GameState](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts#176-196) |
| [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) | Accumulate events into `matchMemory`, keep last 30 |
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Inject `MATCH HISTORY` section into prompt |

### Expected Outcome

- Units remember critical events from earlier rounds (enemy positions, deaths, damage dealt)
- Scouts' REVEAL becomes strategically valuable because the info persists
- Units can track enemy behavior patterns and adapt ("enemy monk always stays behind the warrior")
- Decision quality improves in later rounds because more context is available
- Token budget is managed by keeping only the last ~30 events

---
---
---

## Issue #11: No Role Assignment or Formation System

**Priority**: HIGH
**Impact**: 7/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)
**Related Files**: [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts)

---

### Problem Statement

Five units spawn and are told "destroy the enemy tower." Whether you're a warrior with
80 HP and melee damage or a monk with 40 HP and heals, you receive the same generic
strategic guidance. There's no system that says:

- "Warrior: you are the VANGUARD. Lead the push and draw enemy fire."
- "Monk: you are the MEDIC. Stay behind the warrior at all times."
- "Scout: you are the FLANKER. Go around the side while the main force pushes center."

Without explicit roles, 5 LLM agents independently invent their own strategies, leading
to a disorganized mess where everyone tries to be a hero.

### Root Cause Analysis

The system prompt in [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) [buildSystemMessage()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts#6-61) (line 6) treats all units
identically except for their stat block and ability description. There's no concept of
a team formation, a unit's role within the team, or a chain of command.

The default prompts proposed in Issue #6 help individually, but they don't create a
TEAM STRATEGY. Each unit still acts on its own priorities without understanding how
those priorities fit into a larger plan.

### Impact on Agent Behavior

- **Everyone charges**: All 5 units rush toward enemies because each thinks it's the
  main attacker
- **Healer abandonment**: The monk pushes forward with the group instead of staying safe
  in the back, dying early and removing the team's sustain
- **No flanking**: All units converge on the same path, making the team predictable and
  easy to AoE
- **No objective split**: Nobody volunteers to "distract the enemy while 2 units push
  tower from the flank"

### Detailed Implementation Plan

#### Step 1: Create a Team Formation Analyzer

```typescript
// src/lib/server/engine/teamFormation.ts [NEW]

import type { GameState, MutableUnit, Team, Position } from '$lib/types/game.js';
import { oppositeTeam, euclideanDistance } from '$lib/types/game.js';

export type UnitRole = 'vanguard' | 'flanker' | 'support' | 'sniper' | 'scout_recon';

export function assignRoles(state: GameState, team: Team): Map<string, UnitRole> {
    const roles = new Map<string, UnitRole>();
    const teamUnits = [...state.units.values()]
        .filter(u => u.team === team && u.alive);

    for (const unit of teamUnits) {
        switch (unit.unitClass) {
            case 'warrior':
                roles.set(unit.id, 'vanguard');
                break;
            case 'lancer':
                roles.set(unit.id, 'flanker');
                break;
            case 'archer':
                roles.set(unit.id, 'sniper');
                break;
            case 'monk':
                roles.set(unit.id, 'support');
                break;
            case 'scout':
                roles.set(unit.id, 'scout_recon');
                break;
        }
    }

    return roles;
}

export function getRoleInstructions(role: UnitRole, teamUnits: MutableUnit[]): string {
    const vanguard = teamUnits.find(u => u.unitClass === 'warrior');
    const support = teamUnits.find(u => u.unitClass === 'monk');

    switch (role) {
        case 'vanguard':
            return `YOUR ROLE: VANGUARD (Frontline Tank)
- You lead the team's advance. Move ahead of your allies.
- Draw enemy attention so squishier allies (archer, monk) stay safe.
- Use DEFEND on any ally being targeted by enemies.
- Stay within 2 tiles of the monk so they can heal you.
- Your death is costly but acceptable if it protects the team.`;

        case 'flanker':
            return `YOUR ROLE: FLANKER (Aggressive Striker)
- Take a different path from the vanguard to attack enemies from the side.
- Use PIERCE to burst through enemy formations and hit their backline.
- Target isolated enemies, especially archers and monks.
- Don't stack on top of the vanguard — spread the threat.
- Rejoin the main group if you're low HP.`;

        case 'sniper':
            return `YOUR ROLE: SNIPER (Ranged Damage)
- Stay behind the vanguard at maximum attack range.
- NEVER be the closest unit to an enemy — let the warrior tank.
- Use RAIN when 2+ enemies are clustered together.
- Seek elevation for HIGH GROUND passive (+1 range).
- Attack the weakest visible enemy to secure kills.`;

        case 'support':
            return `YOUR ROLE: SUPPORT (Team Healer)
- Stay behind ALL other allies — you are the highest-priority target.
- HEAL the ally with the lowest HP whenever the ability is available.
- Stay within 2 tiles of the vanguard (warrior) at all times.
- Your survival is MORE IMPORTANT than dealing damage.
- Only attack if all allies are full HP and an enemy is in range.`;

        case 'scout_recon':
            return `YOUR ROLE: RECONNAISSANCE (Intel & Speed)
- Move ahead of the team to find enemies — use your 7 movement speed.
- Use REVEAL when you spot enemies or at the start of combat.
- Stay in bushes when possible for concealment and BUSH RUNNER bonus.
- Report enemy positions to the team by moving near allies after scouting.
- Don't engage alone — your 30 HP means you die in 2 hits.`;
    }
}
```

#### Step 2: Inject Role Into System Prompt

```typescript
// In promptBuilder.ts buildMessages():
const roles = assignRoles(state, unit.team);
const role = roles.get(unit.id);
const teamUnits = [...state.units.values()].filter(u => u.team === unit.team && u.alive);
const roleInstructions = role ? getRoleInstructions(role, teamUnits) : '';

// Add to system message:
systemMessage += `\n\n${roleInstructions}`;
```

### Files to Modify

| File | Change |
|------|--------|
| `src/lib/server/engine/teamFormation.ts` | **[NEW]** Role assignment and role-specific instructions |
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Inject role instructions into system prompt |

### Expected Outcome

- Clear division of labor: warrior tanks, monk heals, archer stays back, scout flanks
- Emergent formations where units maintain proper spacing
- Monk survival rate increases dramatically because it stays behind the frontline
- Team effectiveness multiplied because each unit optimizes for its role, not generic "try everything"

---
---
---

## Issue #12: LLM Temperature Not Tuned for Tactical Decisions

**Priority**: MEDIUM
**Impact**: 6/10
**Primary File**: [src/lib/server/llm/openrouter.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/openrouter.ts)
**Related Files**: [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts)

---

### Problem Statement

The LLM temperature is passed from [UnitLlmConfig](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts#108-113) without any guardrails or defaults
optimized for tactical decision-making. Temperature controls the randomness of LLM
output — higher values produce more creative but unreliable responses, while lower
values produce deterministic, consistent responses.

For a tactical combat game where actions must be precise JSON and decisions should be
optimal, temperature should be LOW (0.1-0.3). But there's no enforcement of this,
and many users may use default temperatures of 0.7-1.0, which introduces random
action choices that look like confused behavior.

### Root Cause Analysis

In [openrouter.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/openrouter.ts) line 39:

```typescript
temperature: config.temperature,
```

And in [types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts) lines 108-112:

```typescript
export type UnitLlmConfig = {
    readonly model: string;
    readonly temperature: number;
    readonly maxTokens: number;
};
```

There's no default value, no clamping, and no recommendation. If a player sets
temperature to 1.0, the LLM will frequently choose suboptimal or random actions
because high temperature deliberately introduces randomness into token sampling.

### Impact on Agent Behavior

- **Inconsistent decisions**: The same board state produces different actions each time
  because of high sampling randomness
- **JSON formatting errors**: Higher temperature increases the chance of malformed JSON,
  leading to more parse failures (compounding Issue #3)
- **"Creative" but stupid moves**: The LLM might invent novel but terrible strategies like
  moving backward or attacking thin air
- **Non-reproducible behavior**: Players can't learn from replays because the same setup
  produces different results

### Detailed Implementation Plan

#### Step 1: Set Sensible Defaults and Clamp Values

```typescript
// In openrouter.ts, before the fetch call:

const effectiveTemperature = Math.min(Math.max(config.temperature, 0.0), 0.5);
// Clamp between 0.0 and 0.5 for tactical precision

// In the request body:
temperature: effectiveTemperature,
```

#### Step 2: Provide Recommended Config Constants

```typescript
// In types/game.ts, add:

export const RECOMMENDED_LLM_CONFIG: UnitLlmConfig = {
    model: 'openai/gpt-4o-mini',  // or user's choice
    temperature: 0.2,              // Low for consistent tactical decisions
    maxTokens: 256                 // Enough for thinking + JSON, not wasteful
} as const;

export const TEMPERATURE_TACTICAL = 0.15;  // For combat decisions
export const TEMPERATURE_NARRATIVE = 0.7;  // For flavor text (not used in actions)
```

#### Step 3: Use Different Temperatures for Retries

On retry attempts (from Issue #3), use even lower temperature for more deterministic output:

```typescript
// In turnResolver.ts retry loop:
const retryConfig = {
    ...config,
    temperature: 0.05  // Near-deterministic on retries
};
const llmResult = await callOpenRouter(apiKey, messages, retryConfig);
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/openrouter.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/openrouter.ts) | Clamp temperature to 0.0-0.5 range for action calls |
| [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts) | Add recommended config constants |
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Use lower temperature on retries |

### Expected Outcome

- Actions become more consistent and predictable (in a good way)
- JSON formatting errors decrease because lower temperature favors structured output
- Units make more "textbook" optimal plays instead of random creative choices
- Retry success rate increases with near-deterministic temperature
- Overall match quality improves across all model choices

---
---
---

## Issue #13: No Threat Assessment in the Prompt

**Priority**: MEDIUM
**Impact**: 6/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

When a unit sees enemies, it receives their position, class, and HP. But it gets zero
analysis of HOW DANGEROUS those enemies are. The unit doesn't know:

- "The enemy lancer can reach you next turn and PIERCE you for 30 damage"
- "You're in attack range of 2 enemy archers — you'll take 30 damage next round"
- "The enemy monk just healed — focus fire on it before it heals again"

Without threat analysis, units make decisions in a vacuum. A monk with 15 HP might move
toward a lancer because it doesn't realize the lancer will kill it instantly.

### Root Cause Analysis

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts), the `visible_enemies` section (lines 154-159) provides raw data:

```typescript
visible_enemies: visState.visibleEnemies.map((e) => ({
    id: e.id,
    class: e.unitClass,
    hp: e.hp,
    position: e.position
})),
```

There's no computed threat level, no damage estimation, no "this enemy can kill you
in X hits" calculation. The LLM must independently compute:
- Enemy attack ranges
- Whether the enemy can reach it next turn
- How much damage each enemy can deal
- Whether the enemy has abilities off cooldown

This is the same class of problem as coordinate math — systematic computation that
LLMs fail at consistently.

### Detailed Implementation Plan

#### Step 1: Build a Threat Analyzer

```typescript
// In promptBuilder.ts, new function:

function buildThreatAnalysis(
    unit: MutableUnit,
    state: GameState
): string {
    const visState = buildUnitVisibleState(unit, state);
    if (visState.visibleEnemies.length === 0) {
        return 'THREAT LEVEL: Low — no enemies visible. Advance toward objective.';
    }

    const threats: string[] = [];
    let totalIncomingDamage = 0;
    let immediateThreats = 0;

    for (const enemy of visState.visibleEnemies) {
        const dist = euclideanDistance(unit.position, enemy.position);
        const enemyUnit = state.units.get(enemy.id)!;
        const enemyStats = BASE_STATS[enemyUnit.unitClass];

        // Can this enemy attack us next turn?
        const canReachInOneTurn = dist <= enemyStats.moveSpeed + enemyStats.attackRange;
        const isInAttackRangeNow = dist <= enemyStats.attackRange;

        // How many hits to kill us?
        const hitsToKillUs = Math.ceil(unit.hp / enemyStats.damage);

        // How many hits for us to kill them?
        const hitsToKillThem = Math.ceil(enemyUnit.hp / unit.damage);

        let threat = `- ${enemy.id} (${enemy.unitClass}, ${enemy.hp} HP): `;
        if (isInAttackRangeNow) {
            threat += `⚠️ IN ATTACK RANGE NOW! Can deal ${enemyStats.damage} damage. `;
            totalIncomingDamage += enemyStats.damage;
            immediateThreats++;
        } else if (canReachInOneTurn) {
            threat += `Can reach you next turn. `;
        } else {
            threat += `${Math.round(dist)} tiles away (safe for now). `;
        }

        threat += `Kills you in ${hitsToKillUs} hits. You kill them in ${hitsToKillThem} hits.`;

        // Check for special ability threats
        const enemyCooldown = state.cooldowns.get(enemy.id) ?? 0;
        if (enemyUnit.unitClass === 'lancer' && enemyCooldown === 0 && dist <= 4) {
            threat += ` ⚠️ PIERCE available!`;
        }
        if (enemyUnit.unitClass === 'archer' && dist <= 5) {
            threat += ` Can use RAIN (AoE damage)!`;
        }

        threats.push(threat);
    }

    let header = '';
    if (immediateThreats >= 2) {
        header = `THREAT LEVEL: CRITICAL — ${immediateThreats} enemies can attack you. Expected damage: ${totalIncomingDamage}.`;
    } else if (immediateThreats === 1) {
        header = `THREAT LEVEL: Moderate — 1 enemy in attack range.`;
    } else {
        header = `THREAT LEVEL: Low — no enemies in immediate attack range.`;
    }

    if (totalIncomingDamage >= unit.hp) {
        header += ` *** YOU WILL DIE IF YOU DON'T MOVE OR GET HEALED ***`;
    }

    return `${header}\n${threats.join('\n')}`;
}
```

#### Step 2: Inject Into Prompt

```typescript
prompt += `\n\n${buildThreatAnalysis(unit, state)}`;
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `buildThreatAnalysis()`, inject into prompt |

### Expected Outcome

- Units understand when they're in danger and respond by retreating or defending
- Monks proactively heal allies who are marked as under threat
- Warriors move to DEFEND allies facing multiple attackers
- Low-HP units flee from enemies instead of suicidally engaging
- Focus fire emerges because units can see "this enemy dies in 1 hit" and prioritize it

---
---
---

## Issue #14: Death Reflections Are Too Vague to Drive Learning

**Priority**: MEDIUM
**Impact**: 6/10
**Primary File**: [src/lib/server/memory/deathReflection.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/deathReflection.ts)

---

### Problem Statement

The death reflection system stores records like:

```
"Died in round 3. Killed by lancer (enemy). Position at death: [12,15].
Match result: team lost."
```

This is pure factual data with no STRATEGIC insight. A useful reflection would be:

```
"Died in round 3 to an enemy lancer's PIERCE attack. I was overextended — 12 tiles
ahead of my nearest ally (monk was at [8,20]). Lesson: Stay within healing range
of the monk. The lancer can close 5 tiles per turn + 3 tile PIERCE dash = 8 tile
threat radius."
```

The current reflections don't help the unit avoid the same mistake because they don't
explain WHAT WENT WRONG strategically.

### Root Cause Analysis

In [deathReflection.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/deathReflection.ts) lines 50-71, [buildDeathReflection()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/deathReflection.ts#50-73):

```typescript
return (
    `Died in ${roundNum}. Killed by ${killerDesc}. ` +
    `Position at death: [${unit.position}]. ` +
    `Match result: ${state.winner === unit.team ? 'team won' : ...}.`
);
```

There's no analysis of:
- Was the unit overextended (distance from nearest ally)?
- Was the unit at low HP but didn't retreat?
- Was the unit in a disadvantageous position (surrounded, low ground vs high ground)?
- Could the death have been prevented (monk heal was available but unit was out of range)?
- What enemy behavior pattern led to the death?

### Detailed Implementation Plan

#### Step 1: Enrich Death Reflections with Context

```typescript
// In deathReflection.ts, replace buildDeathReflection():

function buildDeathReflection(unit: MutableUnit, state: GameState): string {
    const deathEvent = state.eventLog.find(
        (e) => e.payload.type === 'unitDeath' && (e.payload as UnitDeathEvent).unitId === unit.id
    );

    const killer = deathEvent ? (deathEvent.payload as UnitDeathEvent).killerUnitId : null;
    const killerUnit = killer ? state.units.get(killer) : null;
    const killerDesc = killerUnit
        ? `${killerUnit.unitClass}`
        : 'environment/unknown';

    // Compute contextual analysis
    const allies = [...state.units.values()].filter(
        u => u.team === unit.team && u.id !== unit.id && u.alive
    );
    const nearestAllyDist = allies.length > 0
        ? Math.min(...allies.map(a => euclideanDistance(unit.position, a.position)))
        : Infinity;

    const wasOverextended = nearestAllyDist > 6;
    const monk = allies.find(a => a.unitClass === 'monk');
    const monkOutOfRange = monk
        ? euclideanDistance(unit.position, monk.position) > 2
        : false;

    let reflection = `Died in round ${state.round} to ${killerDesc}. `;

    if (wasOverextended) {
        reflection += `Was overextended — ${Math.round(nearestAllyDist)} tiles from nearest ally. `;
        reflection += `Lesson: Stay closer to team. `;
    }

    if (monkOutOfRange && monk) {
        reflection += `Monk was ${Math.round(euclideanDistance(unit.position, monk.position))} tiles away — out of healing range. `;
        reflection += `Lesson: Stay within 2 tiles of monk for heals. `;
    }

    if (killerUnit?.unitClass === 'lancer') {
        reflection += `Lesson: Lancers can PIERCE up to 8 tiles — maintain distance or use cover. `;
    }

    if (killerUnit?.unitClass === 'archer') {
        reflection += `Lesson: Archers have 4-tile range — close distance quickly or use rocks for cover. `;
    }

    reflection += `Match result: ${state.winner === unit.team ? 'team won' : state.winner === 'draw' ? 'draw' : 'team lost'}.`;

    return reflection;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/memory/deathReflection.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/deathReflection.ts) | Enrich [buildDeathReflection()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/deathReflection.ts#50-73) with contextual analysis and lessons |

### Expected Outcome

- Units learn actionable lessons from past deaths, not just facts
- "Stay near the monk" and "watch out for lancer PIERCE range" become ingrained behaviors
- Overextension reduces across matches as the lesson accumulates
- Cross-match improvement becomes visible and measurable
- Memory entries have higher information density per character

---
---
---

## Issue #15: Turn Order Information Is Unused by Agents

**Priority**: MEDIUM
**Impact**: 6/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

The prompt includes `turn_order_this_round` — the sequence in which all units will
act. But the LLM has NO guidance on how to USE this information strategically.
Turn order is critically important in tactics games:

- If you act BEFORE an enemy, you can attack first and potentially kill them
- If you act AFTER an enemy, you need to account for their possible actions
- If your monk acts before your warrior, the warrior won't have heal support this turn

Without guidance, units ignore this data entirely.

### Root Cause Analysis

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) line 165:

```typescript
turn_order_this_round: turnOrder
```

This produces output like: `["a_lancer_0", "b_archer_0", "a_warrior_0", ...]`

But the system prompt never mentions turn order. There's no explanation like:
"Units earlier in the turn order act first. Consider whether enemies have already
acted this round when deciding your action."

### Detailed Implementation Plan

#### Step 1: Add Turn Order Context to the Prompt

```typescript
// In promptBuilder.ts buildUserPrompt(), add:

const unitIndex = turnOrder.indexOf(unit.id);
const unitsBeforeMe = turnOrder.slice(0, unitIndex);
const unitsAfterMe = turnOrder.slice(unitIndex + 1);

const enemiesBeforeMe = unitsBeforeMe.filter(id => {
    const u = state.units.get(id);
    return u && u.team !== unit.team && u.alive;
});

const enemiesAfterMe = unitsAfterMe.filter(id => {
    const u = state.units.get(id);
    return u && u.team !== unit.team && u.alive;
});

let turnOrderAdvice = `TURN ORDER ANALYSIS:
- You are unit #${unitIndex + 1} of ${turnOrder.length} this round`;

if (enemiesBeforeMe.length > 0) {
    turnOrderAdvice += `\n- ${enemiesBeforeMe.length} enemies act BEFORE you — they may have already moved/attacked`;
} else {
    turnOrderAdvice += `\n- No enemies act before you — you have initiative!`;
}

if (enemiesAfterMe.length > 0) {
    turnOrderAdvice += `\n- ${enemiesAfterMe.length} enemies act AFTER you — anticipate their response`;
}

// Ally sequencing
const alliesBeforeMe = unitsBeforeMe.filter(id => {
    const u = state.units.get(id);
    return u && u.team === unit.team && u.alive;
}).length;

if (alliesBeforeMe > 0 && unit.unitClass !== 'warrior') {
    turnOrderAdvice += `\n- ${alliesBeforeMe} allies acted before you — check if the situation changed`;
}

prompt += `\n\n${turnOrderAdvice}`;
```

#### Step 2: Add Turn Order Hints to System Prompt

```typescript
// Add to buildSystemMessage():
`
TURN ORDER: Units act in order of Speed stat (highest first). If you act before an enemy,
you can attack or reposition before they respond. If you act after an enemy, consider that
they may have already moved — your target might not be where you expect.
`
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add turn order analysis section, update system message |

### Expected Outcome

- Fast units (Scout speed:7, Lancer speed:5) exploit their initiative advantage
- Units understand whether enemies have already acted and adjust expectations
- The warrior (speed:4) knows it acts after the lancer and plans defensively
- Scout uses REVEAL early in the turn order so later-acting allies benefit

---
---
---

## Issue #16: No Terrain Navigation Advice

**Priority**: MEDIUM
**Impact**: 5/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)
**Related Files**: [src/lib/server/engine/movementResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/movementResolver.ts)

---

### Problem Statement

The prompt lists `visible_terrain` — a list of non-grass tiles within vision — as raw
position/type pairs. But the LLM receives no advice on:

- Which terrain is beneficial to move toward (bushes for stealth, elevation for defense)
- Which terrain is dangerous (dropping off elevation = 5 damage)
- How terrain affects combat (elevation gives 10% damage reduction)
- Where obstacles block potential paths

The LLM must independently understand terrain strategy from the raw type names, which
it does poorly.

### Root Cause Analysis

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) lines 160-163:

```typescript
visible_terrain: visState.visibleTerrain.map((t) => ({
    pos: t.pos,
    type: t.type
})),
```

And while the system prompt (lines 44-51) explains terrain rules in abstract terms,
it doesn't connect those rules to the CURRENT situation. The unit knows "bushes hide
you from enemies beyond 2 tiles" but doesn't know "there's a bush at [7, 26] that's
2 tiles away — moving there would conceal you from the enemies to the north."

### Detailed Implementation Plan

```typescript
// In promptBuilder.ts, new function:

function buildTerrainAdvice(unit: MutableUnit, state: GameState): string {
    const visState = buildUnitVisibleState(unit, state);
    const advice: string[] = [];

    // Current terrain
    const currentTile = state.map.tiles[unit.position[1]][unit.position[0]];
    if (currentTile.terrain === 'bush') {
        advice.push('You are in a BUSH — enemies beyond 2 tiles cannot see you (stealthy).');
    }
    if (currentTile.terrain === 'elevation') {
        advice.push('You are on ELEVATION — you take 10% less damage here.');
    }

    // Nearby beneficial terrain
    const nearbyBushes = visState.visibleTerrain
        .filter(t => t.type === 'bush')
        .filter(t => euclideanDistance(unit.position, t.pos) <= unit.moveSpeed);

    if (nearbyBushes.length > 0 && currentTile.terrain !== 'bush') {
        const closest = nearbyBushes.reduce((a, b) =>
            euclideanDistance(unit.position, a.pos) < euclideanDistance(unit.position, b.pos) ? a : b
        );
        advice.push(`Nearest reachable bush: [${closest.pos[0]}, ${closest.pos[1]}] — move here for stealth.`);
    }

    const nearbyElevation = visState.visibleTerrain
        .filter(t => t.type === 'elevation' || t.type === 'stairs')
        .filter(t => euclideanDistance(unit.position, t.pos) <= unit.moveSpeed);

    if (nearbyElevation.length > 0 && currentTile.terrain !== 'elevation') {
        const closest = nearbyElevation.reduce((a, b) =>
            euclideanDistance(unit.position, a.pos) < euclideanDistance(unit.position, b.pos) ? a : b
        );
        advice.push(`Nearest elevation access: [${closest.pos[0]}, ${closest.pos[1]}] — climb for damage reduction.`);
    }

    // Warn about drop damage
    if (currentTile.elevation > 0) {
        advice.push('WARNING: Moving off elevation without stairs deals 5 damage to you.');
    }

    if (advice.length === 0) {
        return '';
    }

    return `TERRAIN ADVICE:\n${advice.map(a => `- ${a}`).join('\n')}`;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `buildTerrainAdvice()`, inject into prompt |

### Expected Outcome

- Units actively seek bushes for stealth and elevation for damage reduction
- Scouts preferentially path through bushes for BUSH RUNNER bonus
- Archers seek elevation for HIGH GROUND +1 range passive
- Units avoid dropping off elevation accidentally (saving 5 HP)
- Terrain becomes a strategic asset instead of ignored background data

---
---
---

## Issue #17: Token Budget Wasted on Pretty-Printed JSON

**Priority**: MEDIUM
**Impact**: 5/10
**Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

In [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) line 191:

```typescript
prompt += `\n\nCURRENT GAME STATE:\n${JSON.stringify(gameState, null, 2)}`;
```

The `null, 2` arguments produce pretty-printed JSON with indentation and newlines.
On a complex board state with 10 units, multiple terrain tiles, tower data, and turn
order, this can easily consume 800-1200 tokens. With `MAX_PROMPT_LENGTH = 3000`
characters, that's 30-40% of the budget wasted on whitespace and formatting.

This is especially damaging because Token budget is a zero-sum game — every token
spent on formatting is a token that can't be used for strategy guidance, threat
analysis, terrain advice, or team coordination (all the improvements proposed above).

### Root Cause Analysis

`JSON.stringify(gameState, null, 2)` is fine for debugging but terrible for production
prompts. Each indentation level adds spaces, each array element gets its own line, and
nested objects balloon the character count.

For example, a single visible enemy entry:
```json
{
  "id": "b_archer_0",
  "class": "archer",
  "hp": 35,
  "position": [
    15,
    10
  ]
}
```
Takes 7 lines and ~100 characters. The compact version:
```json
{"id":"b_archer_0","class":"archer","hp":35,"position":[15,10]}
```
Takes 1 line and ~60 characters. A 40% reduction.

### Detailed Implementation Plan

#### Step 1: Use Compact JSON Serialization

```typescript
// Replace the pretty-printed JSON with compact:
prompt += `\n\nCURRENT GAME STATE:\n${JSON.stringify(gameState)}`;
```

#### Step 2: Or Better — Use a Custom Human-Readable Format

Instead of raw JSON at all, format the state as concise natural language:

```typescript
function formatGameStateCompact(gameState: Record<string, unknown>): string {
    const s = gameState as any;
    let output = `Round ${s.round}/${s.max_rounds}\n`;
    output += `You: ${s.you.id} (${s.you.class}) at [${s.you.position}] — ${s.you.hp}/${s.you.max_hp} HP`;
    output += `, move:${s.you.effective_move_speed}, range:${s.you.effective_attack_range}`;
    output += `, ability CD:${s.you.ability_cooldown}\n`;
    output += `Friendly tower: [${s.friendly_tower.position}] ${s.friendly_tower.hp} HP\n`;
    output += `Enemy tower: [${s.enemy_tower.position}] ${s.enemy_tower.hp} HP\n`;

    if (s.visible_allies.length > 0) {
        output += `Allies: ${s.visible_allies.map((a: any) =>
            `${a.id}(${a.class}) [${a.position}] ${a.hp}HP`
        ).join(', ')}\n`;
    }

    if (s.visible_enemies.length > 0) {
        output += `Enemies: ${s.visible_enemies.map((e: any) =>
            `${e.id}(${e.class}) [${e.position}] ${e.hp}HP`
        ).join(', ')}\n`;
    }

    return output;
}
```

This produces output like:
```
Round 4/10
You: a_warrior_0 (warrior) at [10,22] — 65/80 HP, move:4, range:1, ability CD:0
Friendly tower: [3,28] 100 HP
Enemy tower: [28,3] 85 HP
Allies: a_monk_0(monk) [8,23] 40HP, a_archer_0(archer) [7,25] 35HP
Enemies: b_lancer_0(lancer) [14,18] 50HP
```

~300 characters instead of ~1200.

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Replace JSON.stringify with compact format function |

### Expected Outcome

- Token budget freed up for strategy guidance, threat analysis, and team coordination
- Faster LLM inference because shorter prompts = fewer input tokens = lower latency
- Lower API costs because fewer tokens are consumed per turn
- No information loss — the same data is communicated in denser format
- Space for ALL the prompt improvements in issues #1-16 without exceeding token limits

---
---
---

## Issue #18: No Last-Known-Position Tracking for Enemies

**Priority**: MEDIUM
**Impact**: 5/10
**Primary File**: [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts)
**Related Files**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts), [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts)

---

### Problem Statement

When an enemy moves out of a unit's vision, it vanishes completely from the prompt.
There's no "last known position" system — the enemy simply disappears as if it never
existed. In military tactics, this is called "situational awareness," and losing it
means units can be ambushed repeatedly.

Real military units track where enemies were last seen and estimate where they might
be now. eval-arena units have no such capability. An enemy that was spotted at [15, 10]
in round 3 is completely forgotten by round 4 if it moves behind a rock.

### Root Cause Analysis

In [fogOfWar.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/fogOfWar.ts) [buildUnitVisibleState()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/fogOfWar.ts#117-169), the `visibleEnemies` list is computed fresh
each round based on current vision. There's no historical tracking:

```typescript
const visibleEnemies: ClientUnit[] = [];
for (const enemy of state.units.values()) {
    if (enemy.team !== team && enemy.alive) {
        const key = positionKey(enemy.position);
        if (effectiveVisible.has(key)) {
            visibleEnemies.push(unitToClient(enemy, state));
        }
    }
}
```

Only enemies CURRENTLY in vision are included. There's no `lastKnownPositions` map.

### Detailed Implementation Plan

#### Step 1: Add Last-Known-Position Tracking to GameState

```typescript
// In types/game.ts, add to GameState:
lastKnownPositions: Map<string, {
    unitId: string;
    unitClass: string;
    position: Position;
    hp: number;
    lastSeenRound: number;
}>;
```

#### Step 2: Update Positions When Enemies Are Spotted

```typescript
// In gameEngine.ts, after each turn's visibility update:

for (const team of ['A', 'B'] as const) {
    const visibleEnemies = getVisibleEnemies(team, state);
    for (const enemy of visibleEnemies) {
        const key = `${team}_saw_${enemy.id}`;
        state.lastKnownPositions.set(key, {
            unitId: enemy.id,
            unitClass: enemy.unitClass,
            position: enemy.position,
            hp: enemy.hp,
            lastSeenRound: state.round
        });
    }
}
```

#### Step 3: Inject Last-Known Positions Into the Prompt

```typescript
// In promptBuilder.ts buildUserPrompt():

const currentlyVisible = new Set(visState.visibleEnemies.map(e => e.id));
const lastKnown: string[] = [];

for (const [key, info] of state.lastKnownPositions) {
    if (!key.startsWith(`${unit.team}_saw_`)) continue;
    if (currentlyVisible.has(info.unitId)) continue; // Currently visible, skip
    if (!state.units.get(info.unitId)?.alive) continue; // Dead, skip

    const roundsAgo = state.round - info.lastSeenRound;
    if (roundsAgo > 0 && roundsAgo <= 5) {
        lastKnown.push(
            `- ${info.unitId} (${info.unitClass}, ~${info.hp} HP) last seen at [${info.position}] ${roundsAgo} round(s) ago`
        );
    }
}

if (lastKnown.length > 0) {
    prompt += `\n\nLAST KNOWN ENEMY POSITIONS (not currently visible):
${lastKnown.join('\n')}
Note: These enemies may have moved since last seen.`;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts) | Add `lastKnownPositions` to [GameState](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts#176-196) |
| [src/lib/server/engine/gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) | Track enemy positions when spotted |
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Inject last-known-position data into prompt |

### Expected Outcome

- Units maintain awareness of enemies even after they leave vision
- Ambush vulnerability decreases because units know "an enemy was last seen nearby"
- Scout's REVEAL information persists — enemies spotted via REVEAL stay in memory
- Units can make informed decisions about whether to advance or hold position
- Strategic planning improves: "I know there's a lancer somewhere to the north"

---
---
---

## Issue #19: Fog of War Vision Not Shared Across Team in Prompts

**Priority**: LOW-MEDIUM  |  **Impact**: 4/10  |  **Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

Each unit's prompt only shows what THAT SPECIFIC UNIT can see — not what the team
collectively can see. A scout that spots 3 enemies far afield cannot share that
vision with the warrior 15 tiles behind it. The warrior's prompt only contains
enemies within ITS 5-tile vision, even though the team has much broader collective
awareness. This is like a military unit where the forward scout radios enemy
positions back to base — but in eval-arena, there IS no radio.

### Root Cause Analysis

In [fogOfWar.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/fogOfWar.ts) [buildUnitVisibleState()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/fogOfWar.ts#117-169) (line 117), vision is computed per-unit.
The function [computeVisibleTiles()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/fogOfWar.ts#8-24) (line 8) DOES compute team-wide vision
(iterating all alive units), but [buildUnitVisibleState()](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/fogOfWar.ts#117-169) — which the prompt
builder uses — only computes individual unit vision. The exception is
`globalRevealActive` (REVEAL ability), but normal play uses per-unit vision.

### Impact on Agent Behavior

- Scout spots 3 enemies to the north but the warrior 15 tiles behind is clueless
- No shared intelligence means scout's reconnaissance is wasted
- Team can't make coordinated decisions based on collective information
- Units walk into engagements blindly when allies already have intel

### Detailed Implementation Plan

Add a "Team Intelligence" section that shares ALLY sightings without changing
fog of war game balance:

```typescript
function buildTeamIntelligence(unit: MutableUnit, state: GameState): string {
    const teamVisible = getVisibleEnemies(unit.team, state);
    const myVisible = new Set(
        buildUnitVisibleState(unit, state).visibleEnemies.map(e => e.id)
    );
    const allySpottedEnemies = teamVisible.filter(e => !myVisible.has(e.id));
    if (allySpottedEnemies.length === 0) return '';

    const intel = allySpottedEnemies.map(e => {
        const spotter = [...state.units.values()].find(u =>
            u.team === unit.team && u.alive && u.id !== unit.id &&
            euclideanDistance(u.position, e.position) <= u.visionRange
        );
        return `- ${e.id} (${e.unitClass}, ${e.hp} HP) at [${e.position}] — spotted by ${spotter?.id ?? 'ally'}`;
    });
    return `ALLY INTELLIGENCE (enemies seen by teammates, outside your vision):\n${intel.join('\n')}`;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `buildTeamIntelligence()`, inject into prompt |

### Expected Outcome

- Units benefit from scout's forward reconnaissance
- Scout's role becomes strategically valuable
- Doesn't change game balance — only prompt information sharing

---
---
---

## Issue #20: No Zones of Control / Danger Map Awareness

**Priority**: LOW-MEDIUM  |  **Impact**: 4/10  |  **Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

Units have no concept of threat zones — areas that enemies can attack on their
next turn. Walking between two enemy archers puts you in both attack ranges, but
the unit can't compute this from raw coordinates. In strategy games, threat zones
are a fundamental concept that LLMs lack intuition for.

### Root Cause Analysis

The prompt shows enemy positions but never computes their threat radii (moveSpeed +
attackRange). The unit must independently calculate danger zones from raw numbers —
exactly the kind of systematic computation LLMs fail at consistently.

### Detailed Implementation Plan

```typescript
function buildDangerZones(unit: MutableUnit, state: GameState): string {
    const visState = buildUnitVisibleState(unit, state);
    if (visState.visibleEnemies.length === 0) return '';

    const cardinals = [
        { name: 'NORTH', dx: 0, dy: -1 }, { name: 'NORTHEAST', dx: 1, dy: -1 },
        { name: 'EAST', dx: 1, dy: 0 },   { name: 'SOUTHEAST', dx: 1, dy: 1 },
        { name: 'SOUTH', dx: 0, dy: 1 },  { name: 'SOUTHWEST', dx: -1, dy: 1 },
        { name: 'WEST', dx: -1, dy: 0 },  { name: 'NORTHWEST', dx: -1, dy: -1 }
    ];

    const dangerDirs: string[] = [];
    const safeDirs: string[] = [];

    for (const dir of cardinals) {
        const checkPos: Position = [
            unit.position[0] + dir.dx * 3,
            unit.position[1] + dir.dy * 3
        ];
        let threats = 0;
        for (const enemy of visState.visibleEnemies) {
            const enemyUnit = state.units.get(enemy.id)!;
            const threatRadius = enemyUnit.moveSpeed + enemyUnit.attackRange;
            if (euclideanDistance(checkPos, enemy.position) <= threatRadius) threats++;
        }
        if (threats > 0) dangerDirs.push(`${dir.name} (${threats} threat${threats > 1 ? 's' : ''})`);
        else safeDirs.push(dir.name);
    }

    let result = 'DANGER ZONES:';
    if (dangerDirs.length > 0) result += `\n  Dangerous: ${dangerDirs.join(', ')}`;
    if (safeDirs.length > 0) result += `\n  Safer: ${safeDirs.join(', ')}`;
    return result;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Add `buildDangerZones()`, inject into prompt |

### Expected Outcome

- Units avoid crossfire between multiple enemies
- Retreats go AWAY from danger, not toward it
- Monks stay in safe directions while warriors advance into threat zones

---
---
---

## Issue #21: Validation Errors Never Fed Back to Future Rounds

**Priority**: LOW-MEDIUM  |  **Impact**: 4/10
**Primary Files**: [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts), [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts), [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

When an action fails validation, the `wasInvalid` flag is set on the event but
NEVER fed back into the unit's next-round prompt. The unit goes into the next
round with no memory of its failure, repeating identical illegal actions for
multiple consecutive rounds.

### Detailed Implementation Plan

```typescript
// In types/game.ts, add to GameState:
lastActionErrors: Map<string, string>;

// In turnResolver.ts, after validation fails:
if (!validation.valid) {
    state.lastActionErrors.set(unitId, validation.reason);
}

// In promptBuilder.ts buildUserPrompt():
const lastError = state.lastActionErrors?.get(unit.id);
if (lastError) {
    prompt += `\n\n⚠️ YOUR LAST ACTION FAILED: ${lastError}
Choose a different action this round.`;
}
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts) | Add `lastActionErrors` to [GameState](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts#176-196) |
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Store validation errors |
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Inject error into next prompt |

### Expected Outcome

- Units stop repeating identical invalid actions across rounds
- Self-correction from explicit error feedback

---
---
---

## Issue #22: No Multi-Turn Planning or Goal Persistence

**Priority**: LOW-MEDIUM  |  **Impact**: 4/10
**Primary Files**: [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts), [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts), [game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts)

---

### Problem Statement

Each round the LLM makes an isolated decision. There's no multi-step plan concept.
The `<thinking>` block is captured but never fed back. Units can't execute complex
strategies requiring sequential actions.

### Detailed Implementation Plan

```typescript
// In types/game.ts, add to GameState:
unitPlans: Map<string, string>;

// In turnResolver.ts, after parsing:
if (thinkingContent) {
    state.unitPlans.set(unitId, thinkingContent);
}

// In promptBuilder.ts buildUserPrompt():
const lastPlan = state.unitPlans?.get(unit.id);
if (lastPlan) {
    prompt += `\n\nYOUR REASONING LAST ROUND:\n---\n${lastPlan}\n---
Continue or adjust your plan based on what has changed.`;
}

// Add to system message:
`PLANNING: Think in multi-turn sequences. State your 1-3 turn plan in <thinking>.
Your reasoning will be fed back next turn so you can track your progress.`
```

### Files to Modify

| File | Change |
|------|--------|
| [src/lib/types/game.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts) | Add `unitPlans` to [GameState](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts#176-196) |
| [src/lib/server/engine/turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) | Persist thinking content |
| [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) | Feed back last reasoning, add planning instructions |

### Expected Outcome

- Units develop and follow multi-turn strategies
- Complex maneuvers become possible: ambushes, flanks, tower rushes

---
---
---

## Issue #23: Scout's REVEAL Undervalued by Prompt Design

**Priority**: LOW  |  **Impact**: 3/10  |  **Primary File**: [src/lib/server/llm/promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts)

---

### Problem Statement

REVEAL's description is static. The LLM can't determine when REVEAL is valuable
(team is blind, allies have abilities ready) vs wasteful (enemies already visible).

### Detailed Implementation Plan

```typescript
function getContextualRevealDescription(state: GameState, unit: MutableUnit): string {
    const totalEnemies = [...state.units.values()]
        .filter(u => u.team !== unit.team && u.alive).length;
    const visible = getVisibleEnemies(unit.team, state).length;
    const hidden = totalEnemies - visible;

    let desc = `REVEAL - Show all enemy positions. CD: 3 rounds.\n`;
    desc += `  Team sees ${visible}/${totalEnemies} enemies.`;

    if (hidden > 0) {
        desc += `\n  *** ${hidden} enemies HIDDEN — REVEAL is highly valuable ***`;
        const archerReady = [...state.units.values()].some(
            u => u.team === unit.team && u.unitClass === 'archer' &&
            (state.cooldowns.get(u.id) ?? 0) === 0
        );
        if (archerReady) desc += `\n  Archer RAIN ready — REVEAL enables targeted AoE!`;
    } else {
        desc += `\n  All enemies visible — REVEAL not needed now.`;
    }
    return desc;
}
```

### Expected Outcome

- Context-aware REVEAL usage: valuable when hidden enemies exist, skipped otherwise

---
---
---

## Issue #24: No Model-Specific Prompt Optimization

**Priority**: LOW  |  **Impact**: 3/10  |  **Primary Files**: [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts), [openrouter.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/openrouter.ts)

---

### Problem Statement

Identical prompts sent to all models (GPT-4o through Llama-7B). Budget models
choke on complex prompts while premium models are underutilized.

### Detailed Implementation Plan

```typescript
type ModelTier = 'premium' | 'standard' | 'budget';

function getModelTier(modelName: string): ModelTier {
    const premium = ['gpt-4o', 'claude-3.5-sonnet', 'claude-3-opus'];
    const standard = ['gpt-4o-mini', 'claude-3-haiku', 'llama-3.1-70b'];
    const lower = modelName.toLowerCase();
    if (premium.some(m => lower.includes(m))) return 'premium';
    if (standard.some(m => lower.includes(m))) return 'standard';
    return 'budget';
}

function buildSystemMessage(unit: MutableUnit, tier: ModelTier): string {
    if (tier === 'budget') {
        return `You are ${unit.unitClass}. Output ONE JSON action.
move: {"action":"move","target":[x,y]}
attack: {"action":"attack","target":"id"}
wait: {"action":"wait"}
ONLY output JSON.`;
    }
    return buildFullSystemMessage(unit); // premium/standard
}
```

### Expected Outcome

- Budget models produce valid JSON more often
- Premium models get full rich context

---
---
---

## Issue #25: Unit Memory Lost on Server Restart

**Priority**: LOW  |  **Impact**: 2/10  |  **Primary File**: [src/lib/server/memory/unitMemory.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/unitMemory.ts)

---

### Problem Statement

[unitMemory.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/unitMemory.ts) uses an in-memory [Map](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/types/game.ts#29-36). Every restart wipes all death reflections
and cross-match learning. The comment says "In production, backed by Supabase."

### Detailed Implementation Plan

```sql
CREATE TABLE unit_memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_slot_id TEXT NOT NULL,
    match_id TEXT NOT NULL,
    round INTEGER NOT NULL,
    event TEXT NOT NULL CHECK (event IN ('death', 'victory', 'note')),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_unit_memories_slot ON unit_memories(unit_slot_id);
```

```typescript
export async function getUnitMemory(unitSlotId: string): Promise<UnitMemoryEntry[]> {
    const { data } = await supabaseAdmin
        .from('unit_memories').select('*')
        .eq('unit_slot_id', unitSlotId)
        .order('created_at', { ascending: false }).limit(10);
    return (data ?? []).map(r => ({
        matchId: r.match_id, round: r.round,
        event: r.event, content: r.content, createdAt: r.created_at
    })).reverse();
}
```

### Expected Outcome

- Memories survive restarts; cross-match learning persists
- Foundation for future RAG implementation

---
---
---

# 📊 Final Summary — All 25 Agent-Only Issues

| # | Issue | Impact | Difficulty | Primary File |
|---|-------|--------|-----------|--------------|
| 1 | No team communication | 10/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 2 | No strategic objective guidance | 10/10 | Low | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 3 | No retry on parse failure | 9/10 | Low | [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) |
| 4 | No retry on validation failure | 9/10 | Low | [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) |
| 5 | No heuristic fallback | 8/10 | Medium | [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) |
| 6 | Player prompt defaults empty | 8/10 | Low | [turnResolver.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/turnResolver.ts) |
| 7 | No pathfinding hints | 8/10 | Low | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 8 | No valid action enumeration | 7/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 9 | Ally abilities invisible | 7/10 | Low | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 10 | No intra-match memory | 7/10 | Medium | [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) |
| 11 | No role assignment | 7/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 12 | Temperature not tuned | 6/10 | Low | [openrouter.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/openrouter.ts) |
| 13 | No threat assessment | 6/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 14 | Death reflections vague | 6/10 | Low | [deathReflection.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/deathReflection.ts) |
| 15 | Turn order unused | 6/10 | Low | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 16 | No terrain advice | 5/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 17 | Token budget wasted | 5/10 | Low | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 18 | No last-known positions | 5/10 | Medium | [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) |
| 19 | Vision not team-shared | 4/10 | Low | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 20 | No zones of control | 4/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 21 | Validation errors silent | 4/10 | Low | [gameEngine.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/engine/gameEngine.ts) |
| 22 | No multi-turn planning | 4/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 23 | REVEAL undervalued | 3/10 | Low | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 24 | No model-specific prompts | 3/10 | Medium | [promptBuilder.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/llm/promptBuilder.ts) |
| 25 | Memory lost on restart | 2/10 | Medium | [unitMemory.ts](file:///c:/Users/Meet%20Patel/Desktop/Projects/eval-arena/src/lib/server/memory/unitMemory.ts) |

---

## 🚀 Recommended Implementation Roadmap

### Phase 1: Quick Wins (~4 hours — dramatic visible improvement)
1. **#3 + #4** — Retry loop with error feedback
2. **#6** — Default strategy prompts per class
3. **#2** — Spatial guidance (direction, distance, waypoints)
4. **#17** — Compact JSON formatting
5. **#12** — Temperature clamping

### Phase 2: Major Improvements (~10 hours)
6. **#7** — Pathfinding hints and waypoints
7. **#8** — Valid action enumeration
8. **#5** — Heuristic fallback engine
9. **#9** — Ally ability/cooldown visibility
10. **#13** — Threat assessment

### Phase 3: Team Intelligence (~10 hours)
11. **#1** — Team intent system
12. **#11** — Role assignment
13. **#19** — Team-shared vision intel
14. **#10** — Intra-match memory

### Phase 4: Polish & Long-Term (~10 hours)
15-25. Turn order, terrain, death reflections, last-known positions,
multi-turn planning, danger zones, validation feedback, REVEAL context,
model-specific prompts, persistent memory

**Phase 1 alone (~4 hours) would produce a dramatic, visible improvement.**
**Total estimated: ~35-40 hours for all 25 issues.**
