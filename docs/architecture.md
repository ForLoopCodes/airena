# System Architecture

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | SvelteKit 5 (runes, TypeScript strict) |
| Adapter | `@sveltejs/adapter-node` (required for SSE streaming) |
| Auth & Database | Supabase (Postgres + Auth + RLS) |
| Styling | Tailwind CSS v4 (Vite plugin) |
| LLM Gateway | OpenRouter API (players provide their own keys) |
| Testing | Playwright (E2E), Vitest (unit) |
| Build | Vite 7 |
| Runtime | Node.js >= 22.12 |

> Redis (Upstash) is planned for state snapshots but not yet wired.

## Directory Structure

```
src/
  app.d.ts                    # SvelteKit type augmentation (locals.user, locals.supabase)
  app.html                    # HTML shell
  hooks.server.ts             # Auth middleware, player rating auto-provisioning
  lib/
    assets/                   # Sprite sheets (units, buildings, terrain, UI)
    components/               # Svelte 5 UI components
      ui/                     # Pixel-art primitive components (buttons, panels, bars)
    game/                     # Client-side game state & rendering
      appState.svelte.ts      # Screen state machine (menu/lobby/playing/results)
      matchState.svelte.ts    # Reactive match state, SSE event processing
      matchConnection.ts      # SSE connection with reconnect backoff
      animationController.svelte.ts  # Animation queue driver
      canvasRenderer.ts       # Tile map canvas rendering
      atlas.ts / atlasDefinitions.ts  # Sprite sheet loading & frame definitions
      cloudOverlay.ts         # Animated cloud layer
      spriteRenderer.ts       # Unit sprite drawing
    server/
      supabase.ts             # Supabase admin + per-request client factory
      crypto.ts               # AES-256-GCM encrypt/decrypt for API keys
      apiKeyService.ts        # API key storage & retrieval
      engine/                 # Game engine (turn resolution, combat, map gen)
      llm/                    # LLM integration (OpenRouter, prompts, parsing)
      match/                  # Match lifecycle (lobby, connections, broadcasting)
      memory/                 # Unit memory system (death reflections, persistence)
    types/
      game.ts                 # Core game types and constants
      protocol.ts             # SSE wire format, all event types
      animation.ts            # Animation type definitions and durations
      loadout.ts              # Loadout types
    utils/
      defaultPrompts.ts       # Per-class default behavioral prompts
      models.ts               # Available LLM model list
    tutorial/                 # Tutorial system (scripted replay)
    supabaseClient.ts         # Browser-side Supabase client
  routes/
    +layout.server.ts         # Root layout: propagates user to all pages
    +page.svelte              # Main app shell: screen switching, canvas, state
    +page.server.ts           # Demo map gen, loadout loading, URL param handling
    api/
      match/                  # Match API (create, join, squad, ready, stream)
      loadouts/               # Loadout CRUD API
      api-key/                # Encrypted API key management
    login/                    # Auth pages (login + register form actions)
    logout/                   # Sign-out endpoint
    loadouts/                 # Loadout management page
    match/[id]/               # Match page (loads match state from memory)
    tutorial/                 # Tutorial page
    test-match/               # Dev test match page
    ui-test/                  # UI component test page
supabase/
  migrations/                 # Database schema migrations
docs/                         # Documentation
static/                       # Static assets
```

## Key Architectural Decisions

### SSE over WebSockets

Server-Sent Events are used for all real-time communication. SSE works natively with SvelteKit's request handlers (no WebSocket upgrade needed), is simpler to deploy behind proxies, and suits the unidirectional server-to-client event flow of matches. Client-to-server actions use standard HTTP POST requests.

### In-Memory Match State

Active matches live entirely in server memory (`matchStore.ts` has a `Map<string, MatchLobbyState>`). This avoids database round-trips during the fast turn loop. The trade-off is that matches are lost on server restart. Post-match persistence to Supabase is planned.

### Per-Unit LLM Configuration

Each unit in a squad has its own LLM settings (model, temperature, maxTokens). This lets players mix models within a team (e.g., a cheap fast model for scouts, a stronger model for warriors) and tune parameters per unit role.

### Sequential Turn Resolution

Turns resolve one unit at a time in speed order, not in parallel. Each action mutates the shared `GameState` before the next unit acts. This ensures deterministic outcomes and lets later units react to earlier actions within the same round.

### Fog of War Filtering at SSE Layer

Fog of war is enforced server-side. The `eventFilter` strips hidden information from SSE events before they reach player connections. Spectators receive unfiltered events. This prevents client-side cheating.

## Data Flow

```
Browser (Svelte 5)
  │
  ├── HTTP POST ──────────► SvelteKit API Routes
  │   (create match,          │
  │    submit squad,           ├── matchManager ──► matchStore (in-memory)
  │    set ready)              ├── supabaseAdmin ──► Supabase (loadouts, keys, ratings)
  │                            └── apiKeyService ──► crypto (AES-256-GCM)
  │
  └── SSE GET ◄────────────── eventBroadcaster
      (match events,              │
       lobby events)              ├── filterEvent (fog of war per connection)
                                  └── connectionManager (tracks SSE connections)

Game Engine (server-side, runs in background after countdown)
  │
  ├── turnResolver ──► promptBuilder ──► callOpenRouter ──► responseParser
  │                                         │
  │                                    OpenRouter API
  │
  ├── actionValidator ──► actionExecutor
  │       │                    │
  │       └── movementResolver (A* pathfinding, line of sight)
  │                            │
  │                       damageCalculator
  │
  ├── fogOfWar (per-unit visibility computation)
  ├── winCondition (tower destruction / timeout tiebreakers)
  └── efficiencyScorer (4-component weighted scoring)
```

## State Management

### Server-Side

- **`MatchLobbyState`** (matchStore) — lobby metadata, player info, squads, ready states, `GameState` reference
- **`GameState`** (game.ts) — full mutable game state: map, units, towers, cooldowns, events, configs

### Client-Side

- **`appState`** — screen navigation state machine (`menu` | `lobby` | `playing` | `results`)
- **`matchState`** — reactive mirror of server game state, populated by SSE events, drives the HUD and event log
- **`animationController`** — consumes animation queue from matchState, interpolates sprite positions per frame, drives the canvas
