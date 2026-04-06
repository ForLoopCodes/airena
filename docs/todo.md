# Eval Arena — MVP TODO

Everything needed to go from current state (engine + types + API stubs) to a playable game.
Items are grouped by category and ordered by dependency. Tackle top-down.

---

## 1. Infrastructure & Config ✅

- [x] **Install production dependencies** — `@supabase/supabase-js`, `@supabase/ssr`, `@sveltejs/adapter-node`
  - `package.json`
- [x] **Create `.env.example`** — Document all required env vars: `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENROUTER_API_KEY` (optional server default)
  - `.env.example`
- [x] **Switch to adapter-node** — Replace `adapter-auto` with `adapter-node` for SSE support
  - `svelte.config.js`
- [x] **Create Supabase server client** — Server-side Supabase client using service role key
  - `src/lib/server/supabase.ts`
- [x] **Create Supabase browser client** — Public client for auth in the browser
  - `src/lib/supabaseClient.ts`
- [x] **Run Supabase migration** — Apply the existing `supabase/migrations/20260221000000_game_tables.sql` to a Supabase project
- [x] **Add Vitest** — Install vitest + @testing-library/svelte, add `test:unit` script
  - `package.json`, `vite.config.ts`

## 2. Authentication ✅

- [x] **Auth hooks** — SvelteKit `hooks.server.ts` to create Supabase server client per request, attach session to `event.locals`
  - `src/hooks.server.ts`
- [x] **Auth layout guard** — Root layout server load function that checks session and passes user to all pages
  - `src/routes/+layout.server.ts`
- [x] **Login / signup page** — Email + password auth (or OAuth) using Supabase Auth; redirect to home on success
  - `src/routes/login/+page.svelte`
- [x] **Logout action** — Server action or API route to sign out
  - `src/routes/logout/+server.ts`
- [x] **Protect API routes** — All match API endpoints (`/api/match/*`) should validate session and extract `playerId` from auth instead of trusting request body
  - `src/routes/api/match/+server.ts`, `[id]/join/+server.ts`, `[id]/squad/+server.ts`, `[id]/ready/+server.ts`
- [x] **Player profile creation** — Auto-create `player_ratings` row on first login
  - `src/hooks.server.ts` or `+layout.server.ts`

## 3. Home / Dashboard Page

- [x] **Home page redesign** — Replace canvas tech demo with: player stats, open matches list, "Create Match" button, recent match history
  - `src/routes/+page.svelte`, `src/routes/+page.server.ts`
- [x] **Match list component** — Shows open lobby matches available to join (fetched from `matches` table where `status = 'lobby'`)
  - Implemented in `src/lib/components/MainMenu.svelte` (lines 135-166: "OPEN LOBBIES" section)
- [ ] **Player stats bar** — Display name, rating, W/L/D record
  - `src/lib/components/PlayerStats.svelte`
- [ ] **Navigation bar** — Persistent nav: logo, home link, profile, logout
  - `src/routes/+layout.svelte` or `src/lib/components/NavBar.svelte`

## 4. Match Lobby

- [x] **Lobby page** — Route `/match/[id]` that shows lobby state, squad builder, ready button. Uses lobby SSE stream for real-time updates.
  - Implemented as `src/lib/components/LobbyOverlay.svelte` (overlay on +page.svelte with SSE via `createLobbyConnection`)
- [x] **Squad builder component** — Pick 5 units (any class combo), name each, write prompts (3000 char max), select model per unit, set temperature/maxTokens
  - `src/lib/components/SquadBuilder.svelte` + `src/lib/components/UnitSlotEditor.svelte`
- [~] **Unit card component** — Shows unit class, name, model, stats. Used in squad builder and lobby display.
  - Editor exists in `UnitSlotEditor.svelte`; read-only opponent `UnitCard.svelte` not yet built
- [x] **Prompt editor** — Textarea with character counter (0/3000), markdown preview optional
  - Implemented in `src/lib/components/UnitSlotEditor.svelte` (lines 77-93: expandable textarea + char counter)
- [x] **Model selector** — Dropdown of OpenRouter models (hardcoded list for MVP: Claude Sonnet, Claude Haiku, GPT-4o, GPT-4o-mini, Gemini Flash)
  - `src/lib/components/ModelSelector.svelte`
- [x] **API key input** — Secure input for player's OpenRouter API key (stored encrypted, shown as masked)
  - Implemented in `src/lib/components/LobbyOverlay.svelte` (lines 389-416) + `src/routes/api/api-key/+server.ts`
- [x] **Ready toggle + countdown** — Ready button; when both ready, show 3-2-1 countdown then redirect to match view
  - Part of lobby page
- [ ] **Opponent preview** — Show opponent's locked squad (class + model + name per unit, but NOT prompts)
  - Part of lobby page

## 5. Game Canvas — Terrain & Map Rendering

- [x] **Terrain tile rendering** — Extend `canvasRenderer.ts` and `mapData.ts` to render elevation, stairs, bush, rock tiles (not just grass). Need sprite assets or colored tile fills.
  - `src/lib/game/canvasRenderer.ts`, `src/lib/game/mapData.ts`, `src/lib/game/atlasDefinitions.ts`
- [x] **Tower rendering** — Draw towers on the map at their positions (colored sprite or placeholder shape + HP bar)
  - `src/lib/game/canvasRenderer.ts` or new `towerRenderer.ts`
- [ ] **Fog of war overlay** — Semi-transparent black tiles over non-visible positions (player views only, not spectators)
  - `src/lib/game/canvasRenderer.ts`
- [ ] **HP bars on units** — Small horizontal bar above each unit sprite showing current/max HP
  - `src/lib/game/spriteRenderer.ts`
- [ ] **Active unit highlight** — Glowing border or highlight on the unit whose turn is currently resolving
  - `src/lib/game/spriteRenderer.ts`
- [ ] **Floating damage numbers** — "+15" or "-25" text that pops up and fades when damage/healing occurs
  - New overlay in canvas render loop
- [~] **Connect canvas to matchState** — TileMapCanvas currently uses hardcoded map + sprites. Wire it to read from `matchState` (units, towers, fog, terrain from server map)
  - Pipeline exists (`matchState` → `animationController` → sprites → `TileMapCanvas`); needs cleanup/verification

## 6. Match View (Live Game)

- [x] **Match view page** — Route `/match/[id]/live` (or reuse `/match/[id]` with phase detection). Connects to SSE stream, renders canvas + HUD.
  - Implemented as overlay system in `+page.svelte` using `appState.screen` states; `GameHud.svelte` auto-connects via `createMatchConnection`
- [x] **Game HUD component** — Sidebar/overlay showing: round counter, turn order queue, tower HP bars, team unit list with HP/cooldowns
  - `src/lib/components/GameHud.svelte`
- [x] **Event log panel** — Scrolling log of game events ("Scout reveals 3 enemies", "Lancer pierces Archer for 30 damage")
  - `src/lib/components/EventLog.svelte`
  - Part of HUD or standalone component
- [x] **LLM response viewer** — For spectators / own team: expandable panel showing raw LLM response per turn (what the AI "thought")
  - `src/lib/components/LlmResponseViewer.svelte`

## 7. Match Results / Post-Game

- [x] **Results screen** — Shown when `matchEnd` event arrives: winner banner, efficiency scores, tower HP comparison, unit survival summary
  - `src/lib/components/ResultsOverlay.svelte`
- [ ] **Prompt reveal** — After match, show all prompts for both teams side by side
  - `src/lib/components/PromptReveal.svelte`
- [x] **Play again / return home** — Buttons to create a rematch or go back to dashboard
  - "PLAY AGAIN" button in `ResultsOverlay.svelte`

## 8. Replay System

- [ ] **Persist event log to Supabase** — After match ends, write all `eventLog` entries to `match_events` table
  - `src/lib/server/engine/gameEngine.ts` (post-match), `src/lib/server/match/matchManager.ts`
- [ ] **Persist match result** — Write `match_results` row with tower HPs, efficiency, rating changes
  - `src/lib/server/match/matchManager.ts`
- [ ] **Replay page** — Load events from Supabase, replay through `processEvent()` pipeline with playback controls
  - `src/routes/match/[id]/replay/+page.svelte`, `src/routes/match/[id]/replay/+page.server.ts`
- [ ] **Match history page** — List of player's past matches with outcomes, link to replay
  - `src/routes/history/+page.svelte`

## 9. Rating System

- [ ] **Elo calculation** — Compute rating changes on match end (K=40 new players, K=20 settled)
  - `src/lib/server/engine/ratingCalculator.ts` (new)
- [ ] **Update ratings in Supabase** — Write new ratings after each match
  - Part of post-match persistence
- [ ] **Leaderboard page** — Top players by rating
  - `src/routes/leaderboard/+page.svelte`

## 10. Unit Slots & Persistent Memory

- [ ] **Unit slot CRUD UI** — Player can create/edit/delete unit slots (persistent unit identities with names and class)
  - `src/routes/units/+page.svelte`, `src/lib/components/UnitSlotManager.svelte`
- [ ] **Wire unit memory to Supabase** — Replace in-memory `unitMemory.ts` with actual Supabase reads/writes to `unit_slots` table
  - `src/lib/server/memory/unitMemory.ts`
- [ ] **Memory display** — Show a unit slot's accumulated memory entries (death reflections, victory notes)
  - `src/lib/components/UnitMemoryView.svelte`
- [ ] **Link slots in squad builder** — When building a squad, optionally link each unit to an existing slot to carry over memory
  - `src/lib/components/SquadBuilder.svelte`

## 11. Wagering (Post-MVP)

- [ ] **Wager input on match creation** — Set wager amount when creating a match
- [ ] **Wager display in match list** — Show wager amount on open matches
- [ ] **Wager acceptance on join** — Player B must confirm matching the wager
- [ ] **Payout logic** — Winner gets pot minus 5% fee; draw returns wagers
- [ ] **$EVAL token integration** — Connect to token contract/balance system

## 12. Polish & QA

- [ ] **Loading states** — Skeleton loaders for match list, lobby, game init
- [ ] **Error handling** — Toast notifications for API errors, SSE disconnects, invalid actions
- [ ] **Responsive layout** — Mobile-friendly lobby and HUD (canvas can stay desktop-focused)
- [ ] **Sound effects** — Optional: attack sounds, ability sounds, death sound, round start chime
- [ ] **Accessibility** — Keyboard nav for lobby, screen reader labels
- [ ] **Unit tests** — Engine modules: damage calc, movement, fog of war, action validation, turn order, win conditions
  - `src/lib/server/engine/__tests__/`
- [ ] **E2E tests** — Full flow: login → create match → join → squad → ready → watch → results
  - `e2e/`

---

## Suggested Build Order

The fastest path to "playable in a browser":

1. **Infra** (#1) — deps, env, adapter, Supabase client
2. **Auth** (#2) — login page, hooks, protected routes
3. **Home page** (#3) — match list, create match
4. **Lobby** (#4) — squad builder, ready flow
5. **Canvas upgrades** (#5) — terrain, towers, HP bars, fog, wire to matchState
6. **Match view** (#6) — HUD, event log, SSE connection
7. **Results** (#7) — victory screen, prompt reveal
8. **Replay + history** (#8) — Supabase persistence, replay viewer
9. **Ratings** (#9) — Elo, leaderboard
10. **Unit slots** (#10) — persistent memory UI
11. **Wagering** (#11) — post-MVP
12. **Polish** (#12) — ongoing
