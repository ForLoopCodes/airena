import type { GameState, MutableUnit } from '$lib/types/game.js';
import { euclideanDistance } from '$lib/types/game.js';

export function buildFailurePatterns(state: GameState, unit: MutableUnit): string[] {
  const patterns: string[] = [];
  const allies = [...state.units.values()].filter((u) => u.team === unit.team && u.alive && u.id !== unit.id);
  if (!unit.alive) patterns.push('Unit died this match; prioritize safer spacing and retreat thresholds.');
  if (allies.length) {
    const nearest = Math.min(...allies.map((a) => euclideanDistance(unit.position, a.position)));
    if (nearest > 5) patterns.push('Frequent isolation detected; stay within 3-4 tiles of allies.');
  }
  const waits = state.eventLog.filter((e) => e.payload.type === 'turnResolve' && e.payload.unitId === unit.id && e.payload.action.kind === 'wait').length;
  if (waits >= 2) patterns.push('High wait frequency detected; favor low-risk move/attack when uncertain.');
  return patterns.slice(0, 3);
}
