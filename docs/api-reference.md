# API Reference

All endpoints are SvelteKit server routes. Authentication is via Supabase session cookies (`locals.user`). JSON request bodies unless noted otherwise.

## Match Endpoints

### `POST /api/match` — Create Match

Creates a new lobby. Caller becomes Player A.

**Auth:** Required

**Request:**
```json
{ "displayName": "string" }
```

**Response (200):**
```json
{ "matchId": "string" }
```

**Errors:**
- `401 { error: "Unauthorized" }`
- `400 { error: "Missing displayName" }`

---

### `POST /api/match/quick-play` — Quick Play

Joins the oldest open lobby, or creates a new one if none are available.

**Auth:** Required

**Request:**
```json
{ "displayName": "string" }
```

**Response (200):**
```json
{ "matchId": "string", "slot": "A" | "B" }
```

`slot` is `"B"` if an existing lobby was joined, `"A"` if a new one was created. On race-condition join failure, falls through to creating a new lobby.

**Errors:**
- `401 { error: "Unauthorized" }`
- `400 { error: "Missing displayName" }`

---

### `POST /api/match/{id}/join` — Join Match

Join a specific match as Player B.

**Auth:** Required

**Request:**
```json
{ "displayName": "string" }
```

**Response (200):**
```json
{ "success": true }
```

**Errors:**
- `401 { error: "Unauthorized" }`
- `400 { error: "Missing displayName" }`
- `400 { error: "..." }` — match not found, already full, already joined

---

### `POST /api/match/{id}/squad` — Submit Squad

Submit 5-unit squad configuration and API key.

**Auth:** Required

**Request:**
```json
{
  "openrouterApiKey": "string | '__saved__'",
  "saveApiKey": false,
  "units": [
    {
      "slotIndex": 0,
      "unitClass": "warrior | lancer | archer | monk | scout",
      "name": "string",
      "model": "string",
      "prompt": "string (max 3000 chars)",
      "temperature": 0.7,
      "maxTokens": 1024
    }
  ]
}
```

The sentinel value `"__saved__"` for `openrouterApiKey` resolves the player's stored encrypted key. If `saveApiKey: true` with a real key, it is persisted server-side.

**Response (200):**
```json
{ "success": true }
```

**Errors:**
- `401 { error: "Unauthorized" }`
- `400 { error: "Missing squad" }`
- `400 { error: "Invalid squad: need API key and exactly 5 units" }`
- `400 { error: "No saved API key found" }`
- `400 { error: "Each unit needs unitClass, name, model, and prompt" }`
- `400 { error: "Prompt for <name> exceeds 3000 characters" }`
- `400 { error: "Temperature for <name> must be 0-2" }`
- `400 { error: "maxTokens for <name> must be 512-2048" }`

---

### `POST /api/match/{id}/ready` — Toggle Ready

Toggle player ready state. Triggers countdown when both players are ready.

**Auth:** Required

**Request:**
```json
{ "ready": true }
```

**Response (200):**
```json
{ "success": true, "shouldStart": false }
```

`shouldStart` is `true` when both players are now ready and the match countdown begins.

**Errors:**
- `401 { error: "Unauthorized" }`
- `400 { error: "Missing ready state" }`

---

### `GET /api/match/{id}/stream` — Match SSE Stream

Server-Sent Events stream for live match data. Role is determined server-side from session.

**Auth:** Optional (unauthenticated = spectator)

**Query Params:**
- `lastSequenceId` (optional, default `0`) — for reconnection, replays events after this ID

**Response:** `text/event-stream`

**Headers:** `X-Accel-Buffering: no`, `Connection: keep-alive`, `Cache-Control: no-cache`

See [Match Lifecycle](match-lifecycle.md#sse-game-events) for all event types and the envelope format.

**Errors:**
- `404` (plain text) — match not found

---

### `GET /api/match/{id}/lobby-stream` — Lobby SSE Stream

Server-Sent Events stream for lobby phase updates.

**Auth:** None required

**Response:** `text/event-stream`

See [Match Lifecycle](match-lifecycle.md#lobby-sse-events) for all lobby event types.

Heartbeat: SSE comment every 15 seconds.

---

## Loadout Endpoints

### `GET /api/loadouts` — List Loadouts

Returns all loadouts for the authenticated user.

**Auth:** Required

**Response (200):**
```json
{
  "loadouts": [
    {
      "id": "uuid",
      "name": "string",
      "isLastUsed": false,
      "model": "string",
      "units": [...],
      "createdAt": "ISO string",
      "updatedAt": "ISO string"
    }
  ]
}
```

Ordered: `is_last_used DESC`, then `updated_at DESC`.

---

### `POST /api/loadouts` — Create Loadout

**Auth:** Required

**Request:**
```json
{
  "name": "string (1-50 chars)",
  "model": "string",
  "units": [/* exactly 5 */]
}
```

**Response (200):**
```json
{ "loadout": { ... } }
```

**Errors:**
- `400 { error: "Name is required" }`
- `400 { error: "Name too long (max 50)" }`
- `400 { error: "Need exactly 5 units" }`
- `400 { error: "Maximum 20 loadouts reached" }`
- `409 { error: "A loadout with that name already exists" }`

---

### `PUT /api/loadouts/{id}` — Update Loadout

Partial update. Only include fields to change.

**Auth:** Required

**Request:**
```json
{ "name": "string", "model": "string", "units": [...] }
```

**Response (200):**
```json
{ "loadout": { ... } }
```

**Errors:**
- `404 { error: "Loadout not found or update failed" }` — also covers ownership mismatch

---

### `DELETE /api/loadouts/{id}` — Delete Loadout

**Auth:** Required

**Response (200):**
```json
{ "success": true }
```

Always succeeds (no error if row doesn't exist).

---

### `POST /api/loadouts/last-used` — Save Last Used

Auto-saves the most recently used squad configuration. Replaces any existing "Last Used" loadout.

**Auth:** Required

**Request:**
```json
{ "model": "string", "units": [/* exactly 5 */] }
```

**Response (200):**
```json
{ "success": true }
```

**Errors:**
- `400 { error: "Invalid loadout data" }`

---

## API Key Endpoints

### `GET /api/api-key` — Check API Key

**Auth:** Required

**Response (200):**
```json
{ "hasKey": true, "keyHint": "ab12" }
```
or
```json
{ "hasKey": false }
```

Only the last 4 characters are returned as a hint, never the full key.

---

### `POST /api/api-key` — Save API Key

Encrypts and stores the player's OpenRouter API key.

**Auth:** Required

**Request:**
```json
{ "apiKey": "string (min 10 chars)" }
```

**Response (200):**
```json
{ "success": true, "keyHint": "string" }
```

**Errors:**
- `400 { error: "Invalid API key" }`

---

### `DELETE /api/api-key` — Delete API Key

**Auth:** Required

**Response (200):**
```json
{ "success": true }
```

---

## Auth Endpoints

### `POST /login` — Login (Form Action)

SvelteKit form action (not JSON API). Uses `application/x-www-form-urlencoded`.

**Form Fields:** `email`, `password`

**Success:** Redirects `303` to `/` or to `?redirect=` if it starts with `/match/`

**Failure:** Returns `fail(400)` with `{ email, message }`.

---

### `POST /login?/register` — Register (Form Action)

SvelteKit form action.

**Form Fields:** `email`, `password` (min 6 chars)

**Success:** Redirects `303` to `/`

**Failure:** Returns `fail(400)` with `{ email, message, register: true }`.

---

### `POST /logout` — Logout

Signs out the Supabase session and redirects to `/login`.

**Auth:** None (no-op if not authenticated)

**Response:** Redirect `303` to `/login`
