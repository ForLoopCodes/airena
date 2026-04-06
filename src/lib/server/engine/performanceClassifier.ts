import type { GameState, MutableUnit } from '$lib/types/game.js';

export type PromptStyle = 'aggressive' | 'balanced' | 'defensive' | 'decisive';

export function classifyPromptStyle(unit: MutableUnit, state: GameState): PromptStyle {
  const memory = state.unitMemories.get(unit.id) ?? [];
  const deaths = memory.filter((m) => m.event === 'death').length;
  const wins = memory.filter((m) => m.event === 'victory').length;
  if (deaths >= 3 && wins === 0) return 'defensive';
  if (wins >= 3 && deaths === 0) return 'aggressive';
  if (deaths >= 2 && wins >= 2) return 'balanced';
  return 'decisive';
}

export function buildStyleDirective(style: PromptStyle): string {
  switch (style) {
    case 'aggressive':
      return 'STYLE: Aggressive execution. Convert advantages quickly and pressure objectives.';
    case 'defensive':
      return 'STYLE: Defensive discipline. Prioritize survival, spacing, and safe trades.';
    case 'balanced':
      return 'STYLE: Balanced play. Trade safely and rotate to objectives with team.';
    case 'decisive':
      return 'STYLE: Decisive action. Avoid passivity; pick the highest-value legal action.';
  }
}
