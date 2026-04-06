import type { GameState, MutableUnit } from '$lib/types/game.js';

export function getComboDirective(unit: MutableUnit, allies: MutableUnit[], state: GameState): string | null {
  const enemiesAlive = [...state.units.values()].filter((u) => u.team !== unit.team && u.alive).length;
  if (enemiesAlive === 0) return null;

  const team = [unit, ...allies];
  const ready = (id: string) => (state.cooldowns.get(id) ?? 0) === 0;
  const scout = team.find((u) => u.unitClass === 'scout' && ready(u.id));
  const archer = team.find((u) => u.unitClass === 'archer' && ready(u.id));
  const lancer = team.find((u) => u.unitClass === 'lancer' && ready(u.id));
  const warrior = team.find((u) => u.unitClass === 'warrior');
  const monk = team.find((u) => u.unitClass === 'monk' && ready(u.id));

  if (scout && archer) {
    if (unit.id === scout.id) return 'COMBO WINDOW: REVEAL now for archer follow-up RAIN.';
    if (unit.id === archer.id) return 'COMBO WINDOW: Scout reveal available. Hold angle and RAIN clustered enemies.';
  }

  if (archer && lancer) {
    if (unit.id === archer.id) return 'COMBO WINDOW: RAIN first, then lancer PIERCE weakened target.';
    if (unit.id === lancer.id) return 'COMBO WINDOW: Archer setup available. PIERCE finisher target after AoE.';
  }

  if (warrior && monk && unit.id === warrior.id) {
    return 'COMBO WINDOW: DEFEND low-HP ally to buy monk HEAL tempo.';
  }

  if (warrior && monk && unit.id === monk.id) {
    return 'COMBO WINDOW: Warrior front line active; prioritize HEAL on focused ally.';
  }

  return null;
}
