# Component Architecture

## Screen State Machine

The app uses a single-page architecture with screen switching managed by `appState`:

```
menu ──(create/join)──► lobby ──(match starts)──► playing ──(animations done)──► results
  ▲                                                  ▲                              │
  │                                                  │                              │
  └──────────────────(play again)────────────────────┼──────────────────────────────┘
                                                     │
                                        menu ──(spectate URL)──► playing (spectator)
```

States:
- **menu** — main dashboard, match list, create/join buttons
- **lobby** — squad configuration, ready flow, waiting for opponent
- **playing** — live match canvas with HUD
- **results** — post-match scores and prompt reveal

## Component Hierarchy

```
+page.svelte (root shell)
  ├── TileMapCanvas           # Always rendered (shared background canvas)
  ├── dark overlay div        # Visible except during 'playing'
  │
  ├── [menu] MainMenu
  │     ├── UIButton (Create Lobby / Quick Play)
  │     └── open matches list
  │
  ├── [lobby] LobbyOverlay
  │     ├── SquadBuilder
  │     │     └── UnitSlotEditor (×5)
  │     ├── UnitEditModal       # Opens on unit edit
  │     ├── LoadoutSelector     # Load saved squad presets
  │     ├── API key input
  │     └── ready button
  │
  ├── [playing] GameHud
  │     ├── round counter
  │     ├── turn order queue
  │     ├── tower HP bars (UIBar)
  │     ├── unit list with HP/cooldowns
  │     ├── UnitInspectionPanel  # Selected unit details
  │     └── EventLog            # Scrolling event feed
  │
  └── [results] ResultsOverlay
        ├── winner banner
        ├── efficiency scores
        ├── tower HP comparison
        └── "Play Again" button
```

## State Instances

The root `+page.svelte` creates three global state instances:

```typescript
const appState = createAppState();           // Screen navigation
const matchState = createMatchState();       // Live match data (SSE-driven)
const controller = createAnimationController(matchState);  // Sprite animation
```

### `appState` (appState.svelte.ts)

Manages screen transitions and match context:
- `screen` — current screen (`'menu'` | `'lobby'` | `'playing'` | `'results'`)
- `matchId` — active match ID
- `playerSlot` — `'A'` | `'B'` | `null` (null = spectator)
- `playerId` — authenticated user ID

### `matchState` (matchState.svelte.ts)

Full reactive mirror of server game state. Key fields:
- `phase` — `'connecting'` | `'lobby'` | `'running'` | `'finished'`
- `units` — `Map<string, ClientUnit>` with HP, position, alive status
- `towerA` / `towerB` — tower positions and HP
- `animationQueue` — pending visual animations
- `eventLog` — display events (capped at 100)
- `unitTurnData` — per-unit last action, thinking, LLM metadata
- `visibleTiles` — fog-of-war tile set (players only)
- `winner`, `winCondition`, `efficiencyA`, `efficiencyB`

Processes SSE events via `processEvent(envelope)` which dispatches to typed handlers.

### `animationController` (animationController.svelte.ts)

Consumes animations from `matchState`'s queue, interpolates sprite positions per frame.

## Key Components

### TileMapCanvas

Canvas-based game board. Renders in all screens (demo map when not in a match).

- Accepts `scene` (tile data), `sprites` (unit sprites), `onFrame` (tick callback)
- Auto-pans in menu/lobby; follows active unit during play
- Renders: terrain tiles → elevation → unit sprites → clouds

### LobbyOverlay

Full lobby UI with SSE connection for lobby events:
- Creates `createLobbyConnection()` on mount
- Manages squad configuration via SquadBuilder
- Handles API key input (check saved → enter new → save option)
- Ready toggle with countdown display

### GameHud

In-game sidebar overlay:
- Real-time round/turn display
- Tower HP bars (UIBar components)
- Unit list with HP, cooldown timers, alive status
- Unit selection → UnitInspectionPanel with last action, thinking content, raw LLM response
- EventLog for scrolling game event feed

### ResultsOverlay

Post-match display:
- Winner/loser/draw banner
- Efficiency scores for both teams
- Tower HP comparison
- Revealed prompts (from `promptReveal` event)
- "Play Again" button → reset and return to menu

## Canvas Rendering Pipeline

The `TileMapCanvas` component drives a requestAnimationFrame loop:

```
Each frame:
  1. controller.tick(deltaMs)     # Advance animations, update sprite positions
  2. clearCanvas()
  3. renderTileMap()              # Draw terrain tiles from atlas spritesheets
  4. renderSprites()             # Draw unit sprites at interpolated positions
  5. renderCloudOverlay()        # Animated cloud layer on top
```

### Tile Rendering

- Viewport-culled: only visible tiles are drawn
- Atlas-based: tile IDs map to spritesheet regions
- Isometric-style with elevation layers

### Sprite Rendering

- Each alive unit has a `PlacedSprite` with pixel position, atlas reference, animation state
- Sprites are rebuilt from `matchState.units` after each animation completes
- Team-colored: Red for team A, Blue for team B

## Animation System

Animations are queued by `matchState.processEvent()` and consumed by `animationController.tick()`.

### Animation Types

| Type | Visual |
|---|---|
| `move` | Multi-waypoint linear path following |
| `attack` | Lunge toward target and return (12px offset) |
| `death` | Opacity fade 1 → 0 |
| `ability/pierce` | Unit travels along pierce path |
| `ability/reveal` | Opacity pulse 1 → 0.5 → 1 |
| `ability/defend` | Guard animation sheet plays in place |
| `ability/rain` | Rain animation sheet plays in place |
| `ability/heal` | Heal animation sheet plays in place |
| `wait` | No visual (instant) |
| `roundTransition` | No visual (pause between rounds) |
| `towerDamage` | No visual (HUD shows HP change) |

### Deferred State Mutations

Position and death state changes are applied via `onComplete` callbacks after animations finish, keeping the visual and data state in sync:
- Move: position updates after move animation completes
- Death: `alive = false` after fade animation completes
- HP: updated immediately (visible in HUD during animation)

### Playback Speed

`matchState.playbackSpeed` scales animation durations. The controller divides each animation's base duration by the speed multiplier.

### Sprite Sheet Switching

On animation start, sprites switch to the appropriate atlas:
- Idle → Run (for move)
- Idle → Attack (for attack, non-looping)
- Idle → Guard/Heal (for abilities)

After completion, all alive sprites revert to Idle.

## UI Component Library

Pixel-art UI primitives in `src/lib/components/ui/`. See [UI Elements](ui-elements.md) for full documentation.

| Component | Description |
|---|---|
| UIButton | 9-slice resizable button (big/small/tiny, blue/red) |
| UIBanner | Asymmetric-bordered decorative panel |
| UIRibbon | Horizontal label strip (5 colors, 2 sizes) |
| UIBar | Health/progress bar (3-slice frame + fill) |
| NineSlicePanel | Generic 9-slice scalable panel |
| ThreeSliceStrip | Horizontally stretchable 3-slice strip |
| AnimatedSprite | Canvas sprite sheet animation |
| Spinner | Loading indicator |

All default to `scale={2}` for pixel-art rendering. Test page at `/ui-test`.
