# Eval Arena Documentation

Eval Arena is a tactical auto-battler where players draft squads of AI-controlled units, each powered by an LLM of the player's choice. Units fight on a 32x32 grid map with terrain, fog of war, and class-based abilities. Players write behavioral prompts for their units rather than controlling them directly.

## Documentation Index

| Document | Description |
|---|---|
| [Architecture](architecture.md) | System architecture, tech stack, directory structure, key design decisions |
| [Match Lifecycle](match-lifecycle.md) | Full match flow from lobby creation through game loop to results |
| [API Reference](api-reference.md) | All HTTP and SSE endpoints with request/response formats |
| [Database Schema](database.md) | All Supabase tables, columns, RLS policies, and indexes |
| [Development Setup](development.md) | Prerequisites, environment setup, scripts, and conventions |
| [LLM Integration](llm-integration.md) | Prompt construction, OpenRouter API, response parsing, unit memory |
| [Component Architecture](components.md) | UI component hierarchy, screen states, canvas rendering, animations |
| [Game Design](game-design.md) | Complete game rules specification (classes, terrain, combat, scoring) |
| [UI Elements](ui-elements.md) | Pixel-art sprite UI component library documentation |
| [TODO](todo.md) | MVP feature checklist and build order |

## Quick Start

See [Development Setup](development.md) to get the project running locally.
