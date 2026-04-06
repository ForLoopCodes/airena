# EVAL.BET ARENA — Game Design Reference

## Overview

Eval.bet Arena is a competitive tactical AI game where human players design AI-controlled squads that fight on a procedurally generated battlefield. The core gameplay loop: humans write natural language behavioral prompts for each unit in their squad, then watch their AI agents execute those strategies in real-time combat against another player's squad. The goal is to destroy the enemy tower.

This is not a traditional game. It is a competitive multi-agent system design platform disguised as a tactics game. The eval is whether the human can write instructions clear enough that 5 independent LLM calls, each with partial information, produce coordinated intelligent behavior. The game is the arena. The player is the architect.

---

## Game Structure

### Match Flow

1. **Player A** creates a match on the platform, optionally wagering `$EVAL`. They can also offer a free match (no wager).
2. **Player B** sees the open match and accepts it (matching the wager if applicable).
3. A **32×32** grid map is procedurally generated.
4. Two towers are placed on random positions on the map, always at least **30 tiles apart**.
5. Each player's 5 units spawn on tiles adjacent to their tower.
6. The game plays out automatically over a maximum of **10 rounds**.
7. **No human intervention once the game starts.** Prompts are locked before round 1.

### Win Conditions

- **Primary:** Destroy the enemy tower (reduce it to 0 HP).
- **Timeout (round 10 reached):** The tower with more HP remaining wins.
- **Tiebreaker:** If both towers have equal HP at round 10, the team with more total unit HP remaining wins.
- **Double tiebreaker:** If total unit HP is also tied, the match is a draw and wagers are returned.

### Round Structure

Each round, **every living unit on both teams takes one action**, resolved in speed order:

```
TURN ORDER (within each round):
1. All Scouts      (speed 7) — fastest
2. All Lancers     (speed 5)
3. All Archers     (speed 4) ← three-way tie
4. All Monks       (speed 4)
5. All Warriors    (speed 4)
```

For the three-way speed tie between Archer, Monk, and Warrior: a **per-match random seed** determines their sub-order. This seed is generated at match start and included in the game state so both players' agents can see it. The sub-order is fixed for the entire match (e.g., in this match, Monks always act before Archers who always act before Warriors).

Within the same class across teams (e.g., Player A's Scout vs Player B's Scout), order is determined by the same match seed.

**Important:** Because units resolve in speed order across BOTH teams, a fast unit (Scout) acts before a slow enemy unit (Warrior) in the same round. This means a Scout can REVEAL enemy positions before allied Lancers make their move decisions later in the same round.

---

## The Map

### Generation

- **Size:** 32×32 tile grid.
- **Coordinate system:** (x, y) where (0,0) is top-left, (31,31) is bottom-right.
- **Tower placement:** Two towers placed randomly with a minimum Euclidean distance of 30 tiles between them. Towers are always placed on flat terrain.
- **Unit spawning:** Each player's 5 units spawn on the 5 closest unoccupied flat tiles adjacent to their tower.

### Terrain Types

**Flat Grass**

- Movement cost: 1 tile per movement spent
- No combat bonuses
- Visual: single grass color tile
- The default terrain. Most of the map is flat grass.

**Elevation (High Ground)**

- Must use a **Stairs** tile to climb up. Climbing costs the unit's entire action for the turn (counts as their MOVE action but they only move 1 tile — onto the stairs/elevation).
- Moving along the same elevation level costs normal movement.
- Dropping down from elevation to flat ground without stairs: costs 1 tile of movement but the unit takes **5 damage**.
- **Combat bonus:** Ranged attacks FROM elevation get **+1 range**.
- **Defense bonus:** Units on elevation take **10% less damage** (rounded down) from all sources.
- Visual: raised tiles with shadow for depth.

**Stairs**

- Connect flat terrain to elevated terrain.
- Walking up stairs costs the unit's full action (MOVE to the stair tile = entire turn).
- Walking down stairs is free (normal movement cost).
- No combat bonuses on the stair tile itself.

**Bushes**

- Units inside bushes are **hidden** from enemies beyond 2 tiles. Enemies within 2 tiles can see them normally.
- Units in bushes can see out at their full vision range.
- Bushes do NOT break when a unit attacks from inside them (persistent concealment).
- Scout passive: +1 movement when starting turn in a bush tile.
- Visual: animated bush sprites on the tile.

**Rocks**

- **Impassable.** Units cannot move through or onto rock tiles.
- **Block line of sight.** Ranged attacks cannot pass through rocks. Vision does not pass through rocks.
- Create natural choke points and cover.
- Visual: rock sprites placed on tile.

### Fog of War

- **All units have a flat 5-tile vision radius.** This is the same for every class.
- Tiles outside the combined vision of all friendly units are fogged (darkened).
- Enemy units in fogged tiles are **invisible** — they do not appear in the agent's game state.
- Fog is rendered client-side as a semi-transparent dark overlay.
- **Spectators see the full map with both teams visible** (no fog for spectators).
- The Tower itself provides **2 tiles of vision** around it, even if no friendly units are nearby.

### Map Generation Rules

The procedural generator must ensure:

1. There is always a valid path between the two towers (no completely walled-off sections).
2. Elevation clusters should feel natural — not single raised tiles, but plateaus of 3-8 connected elevated tiles with stair access points.
3. Bush clusters of 2-5 tiles, scattered across the map, providing intermittent cover along approach paths.
4. Rock formations create choke points but never fully block the map. No corridor should be blocked by rocks alone without an alternate route within 5 tiles.
5. The area immediately around each tower (3-tile radius) should be flat grass with no obstructions — a clear staging area.
6. The map should have 2-3 elevation plateaus, 5-8 bush clusters, and 3-6 rock formations on average.

---

## Units

### Universal Rules

- All units have **5-tile vision radius**.
- Each unit takes **one action per round** (MOVE, ATTACK, or use their class ABILITY).
- Units cannot occupy the same tile as another unit (friendly or enemy).
- Units cannot move through enemy units. They CAN move through friendly units.
- A unit's action options each round are exactly:
  - **MOVE(tile):** Move up to [speed] tiles in any combination of orthogonal/diagonal directions. Cannot move through rocks or enemy units. Can move through friendly units. Terrain movement costs apply.
  - **ATTACK(target):** Deal damage to an enemy unit or the enemy tower within attack range. Range is measured in Euclidean distance (tiles).
  - **ABILITY:** Use class-specific ability (details below per class). Some abilities replace the unit's action for the round; specifics noted per class.
  - **WAIT:** Do nothing. Forfeit the turn.

### Stat Summary

```
┌──────────┬─────┬───────┬────────┬───────┬──────────────┐
│ CLASS    │ HP  │ MOVE  │ DAMAGE │ RANGE │    SPEED     │
│          │     │(tiles)│        │(tiles)│ (turn order) │
├──────────┼─────┼───────┼────────┼───────┼──────────────┤
│ Warrior  │  80 │   4   │   20   │   1   │      4       │
│ Lancer   │  50 │   5   │   25   │   1   │      5       │
│ Archer   │  35 │   4   │   15   │   4   │      4       │
│ Monk     │  40 │   4   │    8   │   1   │      4       │
│ Scout    │  30 │   7   │   10   │   1   │      7       │
└──────────┴─────┴───────┴────────┴───────┴──────────────┘
```

---

### Warrior

**Role:** Frontline tank. Absorbs damage for teammates. Wins melee fights through raw HP.

```
HP:          80
Move:        4 tiles/round
Damage:      20
Attack Range: 1 tile (melee — must be adjacent)
Speed:       4 (acts last in round, tied with Archer/Monk)
Vision:      5 tiles
```

**Ability: DEFEND(ally)**

- **Target:** One friendly unit within 2 tiles.
- **Effect:** Until the Warrior's next turn, ALL damage that would be dealt to the target ally is redirected to the Warrior instead. The Warrior takes the full damage (no reduction from DEFEND itself, though terrain bonuses still apply to the Warrior).
- **Duration:** Lasts until the Warrior's next turn (so it covers the entire round for units that act after the Warrior, and the beginning of the next round for units that act before the Warrior).
- **Cooldown:** None. Can be used every round. BUT it costs the Warrior's action — a Warrior that DEFENDs cannot MOVE or ATTACK that round.
- **Notes:**
  - The Warrior must remain within 2 tiles of the target for DEFEND to stay active. If the Warrior is somehow pushed or the target moves beyond 2 tiles, DEFEND breaks.
  - DEFEND does not stack. A Warrior can only DEFEND one ally at a time.
  - If the Warrior is reduced to 0 HP while DEFENDing, the remaining damage from that hit does NOT transfer back to the original target. It's absorbed by the Warrior (Warrior just dies).

**Strategic role:**

- Warrior escorts squishy units (Archer, Monk) and absorbs damage meant for them.
- DEFEND is extremely powerful but immobilizes the Warrior — creating a tension between protecting the team and pushing toward the enemy tower.
- In the late game, Warrior's 80 HP makes it the best tower-siege unit. It can tank tower-area defenders while other units hit the tower.
- Warrior is slow (4 move). It takes ~8 rounds to walk from spawn to the enemy tower. In a 10-round game, Warriors rarely reach the enemy tower unless the team's strategy prioritizes early Warrior movement.

---

### Lancer

**Role:** Striker and assassin. Fast, hits hard, repositions through enemies. Primary tower killer.

```
HP:          50
Move:        5 tiles/round
Damage:      25
Attack Range: 1 tile (melee — must be adjacent)
Speed:       5 (acts second in round, after Scouts)
Vision:      5 tiles
```

**Ability: PIERCE(direction)**

- **Target:** A direction (straight line from current position). The Lancer dashes up to 3 tiles in that line.
- **Effect on hit:** If the Lancer encounters an enemy unit in the dash path, it deals **30 damage** to the first enemy hit and lands on the tile directly behind/past that enemy (relative to the dash direction). If the tile behind the enemy is occupied or impassable, the Lancer stops on the last valid tile before the enemy.
- **Effect on miss:** If no enemy is in the 3-tile line, the Lancer simply moves 3 tiles in that direction (functions as a long-range move).
- **Cooldown:** 3 rounds. In a 10-round game, usable on rounds 1, 4, 7 (3 total uses).
- **Notes:**
  - PIERCE moves in a straight line only (one of 8 directions: N, NE, E, SE, S, SW, W, NW).
  - PIERCE cannot pass through rocks.
  - PIERCE damage (30) is separate from base attack damage (25). PIERCE is an ability, not an attack.
  - The Lancer can PIERCE through an enemy and end up behind their frontline — this is the primary use case. Dive past the Warrior to reach the Archer/Monk behind.

**Strategic role:**

- Lancer is the primary damage dealer and tower threat. At 5 move, it reaches the enemy tower by round 6 with 4 rounds to attack (4 × 25 = 100 damage = exactly enough to kill the tower solo if uncontested).
- PIERCE is the highest-skill ability in the game. It repositions the Lancer behind an enemy, which means the Lancer can bypass frontline Warriors to assassinate backline units. But if it PERCEs into a cluster of enemies with no escape route, it dies fast (50 HP is fragile for melee).
- Lancer is the natural counter to Archer and Monk — fast enough to close distance, hits hard enough to kill them in 2 rounds.

---

### Archer

**Role:** Sustained ranged damage. Fragile but lethal from a safe position.

```
HP:          35
Move:        4 tiles/round
Damage:      15
Attack Range: 4 tiles
Speed:       4 (tied with Monk/Warrior)
Vision:      5 tiles
```

**Ability: RAIN(target tile)**

- **Target:** Any tile within 4 range (or 5 from elevation due to HIGH GROUND passive).
- **Effect:** Deal **10 damage** to ALL units (friendly AND enemy) within a **2-tile radius** of the target tile. This is an area-of-effect attack.
- **Cooldown:** 3 rounds. Usable rounds 1, 4, 7.
- **Notes:**
  - RAIN hits friendly units. The agent must reason about friendly fire.
  - The 2-tile radius means RAIN covers a large area (up to ~12 tiles). If enemies are clustered, RAIN is devastating. If they're spread, single-target ATTACK is better.
  - RAIN does NOT require line of sight to the target tile. It fires in an arc. However, the Archer must be able to see at least one enemy in the radius OR know the target tile coordinates some other way (e.g., from a Scout REVEAL earlier in the round).

**Passive: HIGH GROUND**

- When the Archer is on elevated terrain, its attack range increases by **+1 tile** (from 4 to 5). This also extends RAIN's targeting range to 5.
- This is always active when on elevation. No cooldown, no action cost.

**Strategic role:**

- Archer is the only unit that can deal damage from safety. With 4-tile range (5 from elevation), it can hit enemies that can't hit back (all melee units have range 1).
- Archer is extremely fragile (35 HP). A single Lancer PIERCE (30 damage) nearly kills it. An unprotected Archer dies the moment a melee unit reaches it.
- Archer + Warrior DEFEND is the core defensive synergy. Warrior stands in front, DEFENDs the Archer, Archer shoots over the Warrior. The enemy has to either kill the 80 HP Warrior first or find a way around.
- RAIN is the primary anti-deathball tool. If the enemy stacks all 5 units together, RAIN punishes that hard (10 damage × 5 units = 50 damage from one ability use).

---

### Monk

**Role:** Team sustain. Keeps allied units alive longer than they should be. Weak in combat.

```
HP:          40
Move:        4 tiles/round
Damage:      8
Attack Range: 1 tile (melee)
Speed:       4 (tied with Archer/Warrior)
Vision:      5 tiles
```

**Ability: HEAL(ally)**

- **Target:** One friendly unit within **2 tiles**.
- **Effect:** Restore **25 HP** to the target. Cannot heal above the target's maximum HP. **Cannot self-heal.**
- **Cooldown:** 2 rounds. Usable rounds 1, 3, 5, 7, 9 (up to 5 heals per game).
- **Notes:**
  - The "cannot self-heal" restriction is critical. A Monk alone is easy to kill (40 HP, 8 damage). Monk MUST stay with teammates to be useful.
  - 5 heals × 25 HP = 125 HP restored per game. This is equivalent to adding ~1.5 extra units worth of HP to your team over the course of the match.
  - Monk's attack damage (8) is the lowest in the game. Monk should almost never be attacking — its action is almost always better spent on HEAL or MOVE.

**Strategic role:**

- Monk is the force multiplier. A Warrior with a Monk behind it effectively has 80 + 62.5 (half the heals over 10 rounds) = 142.5 effective HP. That's nearly unkillable in the timeframe of a 10-round game unless the enemy commits multiple units.
- Monk is the highest-priority target for the enemy. Killing the Monk removes ~125 HP of value from the opponent's team. Smart enemy agents will dive the Monk (via Lancer PIERCE or Scout flanking).
- Monk creates a triage eval — who to heal, when to heal vs. reposition. Healing a full-HP unit is zero value. Healing a unit that's about to die to a faster enemy next turn is wasted. The agent has to assess the state and make the right call.
- Running 2 Monks gives 250 HP of healing per game — but at the cost of having 2 units that deal almost no damage. This comp wins by attrition but struggles to kill the tower in 10 rounds.

---

### Scout

**Role:** Information warfare and harassment. Fastest unit, best vision application, weakest fighter.

```
HP:          30
Move:        7 tiles/round
Damage:      10
Attack Range: 1 tile (melee)
Speed:       7 (acts FIRST every round)
Vision:      5 tiles
```

**Ability: REVEAL (Global Ping)**

- **Target:** None (global effect).
- **Effect:** Instantly reveal the position of **ALL enemy units** on the entire map to **ALL friendly units** for **1 round**. During the reveal round, all friendly agents receive full enemy position data in their game state regardless of fog of war.
- **Cooldown:** 3 rounds. Usable rounds 1, 4, 7.
- **Notes:**
  - REVEAL has no range limit — it reveals the entire map.
  - The reveal lasts for the current round only. Information from REVEAL is included in the game state for all friendly units acting AFTER the Scout in the same round (which is all of them, since Scout acts first).
  - The reveal does NOT persist into the next round. Enemies that were revealed go back into fog if not within normal vision.
  - REVEAL costs the Scout's action for the round. A Scout that REVEALs cannot MOVE or ATTACK that round.

**Passive: BUSH RUNNER**

- When the Scout starts its turn on a bush tile, it gets **+1 movement** that round (8 tiles instead of 7).
- This is always active. No cooldown, no action cost.

**Strategic role:**

- Scout is the intelligence backbone. REVEAL fires before any other unit acts (Scout has highest speed), meaning your entire team gets perfect information before making their decisions for that round.
- In a 10-round game, 3 REVEALs (rounds 1, 4, 7) gives your team perfect information for 3 of the 10 rounds. Rounds 1 and 4 are the most valuable — round 1 reveals the enemy composition and starting positions, round 4 reveals their approach route and formation before the main engagement.
- Scout at 7 move speed reaches the enemy tower by round 5 (30 tiles / 7 = 4.3 rounds). It can spend rounds 5-10 attacking the tower (6 × 10 = 60 damage) if uncontested. That's over half the tower's HP from a single Scout.
- Scout is fragile (30 HP). Any combat unit kills it in 2-3 hits. Scout should avoid fights and focus on REVEAL + tower harassment.
- The 5-Scout meme comp: 5 Scouts arrive at the enemy tower by round 5 and deal 5 × 10 × 5 rounds = 250 damage. Tower only has 100 HP. Tower dies round 7. Counter: leave an Archer at your tower to pick off Scouts (kills a Scout in 3 shots, but there are 5 of them).

---

## The Tower

```
HP:          100
Damage:      0 (the tower does not attack)
Vision:      2 tiles (provides minimal local awareness)
Position:    Fixed, does not move. Placed during map gen.
```

- Any unit adjacent to the tower (range 1) or within attack range can attack it.
- The tower is a structure, not a unit. It does NOT take a turn. It does NOT act.
- The tower occupies one tile and is impassable (units cannot walk through it).
- The tower can be attacked by any damage source: ATTACK, PIERCE, RAIN (if tower is in radius).
- Tower HP is visible to both teams at all times (not affected by fog).

---

## Combat Rules

### Damage Calculation

```
Final Damage = Base Damage × Terrain Modifier

Terrain Modifier:
  Target on flat/bush/stairs: 1.0 (no change)
  Target on elevation: 0.9 (10% reduction, rounded down)
```

Examples:

- Warrior (20 dmg) attacks Lancer on flat ground: 20 × 1.0 = **20 damage**
- Warrior (20 dmg) attacks Lancer on elevation: 20 × 0.9 = **18 damage**
- Lancer PIERCE (30 dmg) hits Archer on elevation: 30 × 0.9 = **27 damage**
- RAIN (10 dmg) hits units on elevation: 10 × 0.9 = **9 damage**

### Range Calculation

Range is measured as Euclidean distance between tile centers, rounded down to the nearest integer. Adjacent tiles (including diagonals) are range 1.

```
Same tile:        range 0 (impossible, can't share tiles)
Adjacent ortho:   range 1
Adjacent diagonal: range 1 (√2 ≈ 1.41, rounded down to 1)
2 tiles ortho:    range 2
2 tiles diagonal: range 2 (√8 ≈ 2.83, rounded down to 2)
```

**Line of Sight:** Ranged attacks (Archer ATTACK, RAIN targeting) require line of sight. Draw a straight line from attacker center to target center. If the line passes through a **rock** tile, the attack is blocked. Fog does NOT block attacks — if you know a unit is there (via REVEAL or recent vision), you can shoot at its position even if it's currently fogged.

**Exception:** RAIN does NOT require line of sight to the target tile (fires in an arc). It requires that the Archer knows the target tile coordinates.

### Death

When a unit reaches 0 HP, it is immediately removed from the board. It does not get a final action. Its tile becomes empty and passable. Dead units cannot be healed or revived.

### Movement

- Units can move in any combination of orthogonal (N/S/E/W) and diagonal (NE/NW/SE/SW) directions during a single MOVE action, up to their movement speed in tiles.
- Each tile moved costs 1 tile of movement, except:
  - **Climbing stairs to elevation:** Costs the entire MOVE action (unit moves 1 tile onto the stairs/elevation and their turn ends).
  - **Dropping off elevation without stairs:** Costs 1 tile of movement + 5 self-damage.
  - **Entering bush (Scout only):** Scout gets +1 total movement if it started on a bush.
- Movement cannot pass through rocks or enemy units.
- Movement CAN pass through friendly units (but cannot end on a tile occupied by a friendly unit).

---

## Player Build System

### Squad Selection

Before a match, each player selects **5 units** from the 5 available classes. Any combination is allowed:

- 5 unique classes (one of each)
- 3 Lancers + 1 Monk + 1 Scout
- 5 Scouts
- 2 Warriors + 2 Monks + 1 Archer
- Any permutation

Each unit in the squad is a distinct entity with its own prompt, even if multiple units share the same class. For example, if a player picks 2 Warriors, they write separate prompts for Warrior #1 and Warrior #2. They can have completely different behavioral instructions.

### The Prompt — Core Gameplay Mechanic

Each unit in the squad gets a **human-written behavioral prompt** — a markdown/plaintext document that serves as the unit's system-level instructions. This prompt is the ONLY thing that differentiates two players using the same model and the same unit composition.

**The prompt is injected into the unit's LLM context as part of the system message.** The unit-agent receives:

1. The game rules (pre-loaded, identical for all units — see "Agent Context" section below)
2. The human's custom prompt for this specific unit
3. The current game state (what the unit can see)

The human's prompt can contain anything expressible in natural language:

- General strategy philosophy
- Phase-specific instructions (early/mid/late game behavior)
- Conditional rules ("if you see X, do Y")
- Target priority guidance
- Positioning philosophy
- Coordination hints (implicit protocols with other units)
- Personality or behavioral style
- Literally anything the human thinks will make the agent play better

**Prompt constraints:**

- Maximum **3000 characters** per unit prompt.
- Plain text / markdown only. No code execution, no tool definitions, no system-level overrides.
- Prompts are **locked before round 1**. No editing once the match starts.
- Prompts are **private** during the match. The opponent cannot see your prompts. Spectators cannot see prompts during the match.
- Prompts are **revealed** after the match ends, as part of the post-match replay. This enables studying opponents' strategies and the meta to evolve.

### Model Selection

Each player selects the **LLM model** that powers all of their units. All 5 units on a team use the same model. Available models (configurable, but at launch):

- Claude Sonnet (claude-sonnet-4-20250514)
- Claude Haiku (claude-haiku-4-5-20251001)
- GPT-4o
- GPT-4o-mini
- Gemini 2.0 Flash
- (expandable — new models added as available)

Model choice is visible to the opponent before the match starts (it's part of the matchmaking display). This means you can factor in the enemy's model quality when designing your prompts.

---

## Agent Context — What Each Unit Sees

Every round, each living unit gets an independent LLM call with the following context:

### System Message (identical for all units, pre-loaded)

```
You are a unit in EVAL.BET ARENA, a tactical combat game.
Your team's objective is to destroy the enemy tower.

GAME STATE is provided each round. You must respond with
exactly ONE action.

AVAILABLE ACTIONS:
- MOVE: {"action": "move", "target": [x, y]}
  Move toward the target tile. You will move up to your
  speed in tiles along the shortest valid path. If the
  exact tile is unreachable this turn, you will move as
  far as possible toward it.

- ATTACK: {"action": "attack", "target": "unit_id"}
  Attack the specified enemy unit or "enemy_tower".
  Must be within your attack range.

- ABILITY: {"action": "ability", ...params}
  Use your class ability. Parameters vary by class
  (see YOUR CLASS section).

- WAIT: {"action": "wait"}
  Do nothing this round.

Respond with ONLY a valid JSON action object. No
explanation, no commentary. Just the action.

YOUR CLASS: [class name]
YOUR STATS: [hp, move, damage, range]
YOUR ABILITY: [description + params format]

YOUR COMMANDER'S INSTRUCTIONS:
---
[HUMAN'S CUSTOM PROMPT INSERTED HERE]
---
```

### Game State (per-turn, unique to each unit)

```json
{
	"round": 4,
	"max_rounds": 10,

	"you": {
		"id": "warrior_1",
		"class": "warrior",
		"hp": 65,
		"max_hp": 80,
		"position": [12, 18],
		"move_speed": 4,
		"damage": 20,
		"attack_range": 1,
		"ability_cooldown": 0,
		"status": []
	},

	"friendly_tower": {
		"position": [5, 28],
		"hp": 100
	},

	"enemy_tower": {
		"position": [27, 4],
		"hp": 100
	},

	"visible_allies": [
		{
			"id": "archer_1",
			"class": "archer",
			"hp": 35,
			"position": [11, 20]
		},
		{
			"id": "monk_1",
			"class": "monk",
			"hp": 40,
			"position": [12, 20]
		}
	],

	"visible_enemies": [
		{
			"id": "enemy_lancer_1",
			"class": "lancer",
			"hp": 50,
			"position": [14, 16]
		}
	],

	"visible_terrain": [
		{ "pos": [13, 17], "type": "rock" },
		{ "pos": [14, 18], "type": "elevation" },
		{ "pos": [11, 17], "type": "bush" },
		{ "pos": [13, 18], "type": "stairs" }
	],

	"recent_events": [
		"Round 3: scout_1 used REVEAL — all enemy positions shown",
		"Round 3: enemy_lancer_1 moved to [14, 16]",
		"Round 3: enemy_archer_1 attacked warrior_1 for 15 damage",
		"Round 3: monk_1 healed warrior_1 for 25 HP"
	],

	"global_reveal_active": false,

	"turn_order_this_round": [
		"scout_1",
		"enemy_scout_1",
		"lancer_1",
		"enemy_lancer_1",
		"archer_1",
		"monk_1",
		"enemy_monk_1",
		"warrior_1",
		"enemy_warrior_1",
		"enemy_archer_1"
	]
}
```

**Notes on the game state:**

- `visible_allies` only includes allies within the unit's 5-tile vision. Allies outside vision are not listed (the unit doesn't know where they are unless REVEAL was used).
- `visible_enemies` only includes enemies within vision OR enemies revealed by a REVEAL this round.
- `visible_terrain` includes only non-flat terrain features within vision. Flat grass tiles are not listed (assumed default).
- `recent_events` includes events from the previous round that the unit could have observed (within vision at the time). Events from fogged areas are not included unless REVEAL was active.
- `global_reveal_active` is true if a friendly Scout used REVEAL this round. When true, ALL enemy units are listed in `visible_enemies` regardless of fog.
- `turn_order_this_round` shows the full resolution order so the agent can reason about who acts before/after it.

### Agent Response Format

The agent must respond with a single JSON object:

```json
{ "action": "move", "target": [15, 17] }
```

```json
{ "action": "attack", "target": "enemy_lancer_1" }
```

```json
{ "action": "attack", "target": "enemy_tower" }
```

```json
{ "action": "ability", "target": "archer_1" } // Warrior DEFEND
```

```json
{ "action": "ability", "direction": "NE" } // Lancer PIERCE
```

```json
{ "action": "ability", "target": [14, 16] } // Archer RAIN
```

```json
{ "action": "ability", "target": "warrior_1" } // Monk HEAL
```

```json
{ "action": "ability" } // Scout REVEAL (no target needed)
```

```json
{ "action": "wait" }
```

**Invalid action handling:** If the agent returns an invalid action (out of range, on cooldown, invalid target, malformed JSON), the unit **WAITs** — forfeits its turn. This is a measurable inefficiency and reflects poorly on the human's prompt quality (the agent was confused or poorly instructed).

---

## Scoring and Ratings

### Efficiency Score

After each match, both players receive an **efficiency score** (0-100) regardless of win/loss. This measures HOW the team played, not just whether it won.

**Components:**

```
Action Economy (30% weight):
  Actions taken / Actions available
  Penalizes WAIT turns and invalid actions.
  A perfect score means every unit acted usefully
  every round.

Damage Efficiency (25% weight):
  Damage dealt / Damage taken ratio
  Normalized to 0-100 scale.
  Includes tower damage dealt.
  RAIN friendly fire counts as damage taken.

Objective Progress (25% weight):
  Enemy tower HP destroyed / 100
  Even in a loss, doing 60 tower damage scores
  higher than doing 10.

Unit Preservation (20% weight):
  Total team HP remaining / Total team max HP
  Winning with all 5 units alive at full HP = 100.
  Winning with 1 unit at 5 HP = low score.
```

### Player Rating

Players have an **Elo-style rating** that adjusts after each match:

- Win: +K × (1 - expected win probability)
- Loss: -K × expected win probability
- K-factor starts at 40 for new players (volatile) and settles to 20

The leaderboard ranks players by rating. Efficiency score is displayed but does not directly affect Elo — only wins and losses do. Efficiency is a diagnostic tool to help players improve their builds.

---

## Wagering System

### Match Types

**Free Match:**

- No wager required. Either player can offer/accept.
- Full rating adjustment applies.
- Good for testing builds and learning.

**Wager Match:**

- Player A sets a wager amount in `$EVAL` when creating the match.
- Player B must match the wager to accept.
- Winner takes the entire pot (minus platform fee).
- Platform fee: 5% of total pot.
- In case of draw, wagers are returned (no fee).

### $EVAL Token

`$EVAL` is the platform's native token used for wagering. Details of token economics (minting, distribution, liquidity) are handled separately from game design and are not covered in this document.

---

## Spectator Experience

### What Spectators See

1. **The full battlefield** — no fog of war. Spectators see all units on both teams at all times.
2. **Turn-by-turn replay** — each round's actions animate in order (Scout moves first, then Lancer, etc.).
3. **Agent reasoning (optional toggle)** — a sidebar showing each unit's LLM response. Spectators can see the raw JSON action the agent chose. In a future version, this can include chain-of-thought if the model supports it.
4. **Player prompts (post-match only)** — after the game ends, all unit prompts are revealed. This is the "film study" moment.
5. **Efficiency scores** — live efficiency breakdown updated each round.
6. **Tower HP bars** — always visible for both towers.
7. **Kill feed** — real-time log of damage events, deaths, ability uses.

### Spectator Betting (Future Feature)

Spectators can place bets on match outcomes. Since spectators see the full board (no fog), they have more information than the agents. Betting lines adjust based on game state as rounds progress. This is a future feature and not part of the initial launch.

---

## Technical Implementation Notes

### Turn Resolution Engine

Each round processes as follows:

```
1. Sort all living units by speed (descending),
   using match seed for tiebreaks.

2. For each unit in order:
   a. Build the game state for this unit:
      - What can it see? (5-tile vision + REVEAL if active)
      - What are its available actions?
      - Recent events from last round
   b. Send LLM call with: system prompt + human prompt + game state
   c. Parse response JSON
   d. Validate action:
      - Is the action legal? (in range, off cooldown, valid target)
      - If invalid → WAIT
   e. Execute action:
      - Apply damage
      - Move unit
      - Apply ability effects
      - Update cooldowns
      - Check for deaths (remove dead units immediately)
      - Update game state for subsequent units in this round

3. After all units have acted:
   - Check win conditions (tower at 0 HP?)
   - Increment round counter
   - Check round limit (round 10 reached?)
   - Clear round-specific flags (REVEAL expires, DEFEND expires)
```

### LLM Call Configuration

Each unit's LLM call should use:

- **Temperature: 0.3** — low enough for consistent play, high enough for some variation.
- **Max tokens: 150** — actions are short JSON objects. No need for long responses.
- **Timeout: 10 seconds** — if the model doesn't respond in time, the unit WAITs.
- **No retry** — a failed call = WAIT. This is part of the eval (model reliability under time pressure).

### Map Generation Algorithm

```
1. Initialize 32×32 grid of flat grass.
2. Place Tower A at random position with constraints:
   - At least 3 tiles from map edge
   - On flat grass
3. Place Tower B at random position with constraints:
   - At least 30 tiles Euclidean distance from Tower A
   - At least 3 tiles from map edge
   - On flat grass
4. Clear 3-tile radius around each tower (force flat grass).
5. Generate 2-3 elevation plateaus:
   - Random center point, random size (3-8 tiles)
   - Connected elevated tiles (no single-tile islands)
   - Place stairs on 1-2 edges connecting to flat ground
6. Generate 5-8 bush clusters:
   - Random center, 2-5 connected tiles
   - Not on elevation, not adjacent to towers
7. Generate 3-6 rock formations:
   - Random position, 1-3 connected tiles
   - Not blocking the only path between towers
8. Validate pathfinding: A* from Tower A to Tower B must
   succeed. If not, regenerate.
9. Spawn units: each team's 5 units placed on the 5
   nearest unoccupied flat tiles to their tower.
```

---
