# Development Setup

## Prerequisites

- **Node.js** >= 22.12
- **Supabase** project (or local Supabase via CLI)
- **OpenRouter API key** (players provide their own; optional server fallback key)

## Environment Variables

Copy `.env.example` to `.env` and fill in:

```env
# Supabase
PUBLIC_SUPABASE_URL=https://your-project.supabase.co
PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# OpenRouter (optional server fallback)
OPENROUTER_API_KEY=your-openrouter-key

# Encryption (64 hex chars = 32 bytes for AES-256-GCM)
ENCRYPTION_SECRET=your-64-char-hex-string
```

Generate an encryption secret:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Installation

```bash
npm install
```

## Database Setup

Apply migrations to your Supabase project:

```bash
supabase db push
```

Or run migrations manually in the Supabase SQL editor from `supabase/migrations/`.

## Running

```bash
npm run dev      # Dev server with HMR
npm run build    # Production build
npm run preview  # Preview production build
```

## Scripts

| Script | Description |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production build |
| `npm run preview` | Preview production build |
| `npm run check` | TypeScript + Svelte type checking |
| `npm run check:watch` | Type checking in watch mode |
| `npm run format` | Format with Prettier |
| `npm run lint` | Check formatting |
| `npm run test:unit` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright E2E tests |
| `npm test` | Run all tests (unit + E2E) |

**Always run `npm run check` before committing.**

## Code Conventions

### Svelte 5 Runes Only

```svelte
<!-- CORRECT -->
let count = $state(0);
let doubled = $derived(count * 2);

<!-- WRONG — no legacy reactive syntax -->
$: doubled = count * 2;
```

### Event Handlers

```svelte
<!-- CORRECT -->
<button onclick={handleClick}>

<!-- WRONG -->
<button on:click={handleClick}>
```

### Exports

```typescript
// CORRECT — named exports
export function myFunction() { ... }
export type MyType = { ... };

// WRONG — no default exports
export default function() { ... }
```

### TypeScript

- Strict mode, no `any` types
- camelCase for variables, PascalCase for components

### Styling

- Tailwind utility classes only, no custom CSS files
- Components under 200 lines; extract when larger

### Server Code

- Supabase queries only in server-side load functions (`+page.server.ts`, `+server.ts`)
- Redis operations only in `$lib/server/redis.ts`
- OpenRouter calls only in `$lib/server/llm/openrouter.ts`
- Never commit `.env`, never disable RLS

## Project Structure

See [Architecture](architecture.md) for the full directory map and design decisions.
