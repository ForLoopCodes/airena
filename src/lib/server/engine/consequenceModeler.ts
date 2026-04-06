import type { GameState, MutableUnit, Position } from '$lib/types/game.js';
import { euclideanDistance, tileRange } from '$lib/types/game.js';
import { getVisibleEnemies } from './fogOfWar.js';

export type ConsequenceHint = {
  title: string;
  details: string;
};

export function modelImmediateConsequences(unit: MutableUnit, state: GameState): ConsequenceHint[] {
  const enemies = getVisibleEnemies(unit.team, state);
  if (!enemies.length) return [];

  const hints: ConsequenceHint[] = [];
  const incomingNow = estimateIncoming(unit.position, unit.team, state);
  if (incomingNow >= unit.hp) {
    hints.push({
      title: 'LETHAL EXPOSURE',
      details: `Current tile can receive ~${incomingNow} damage, which is lethal at ${unit.hp} HP.`
    });
  }

  const target = enemies.reduce((a, b) => (euclideanDistance(unit.position, a.position) < euclideanDistance(unit.position, b.position) ? a : b));
  const midpoint: Position = [
    Math.round((unit.position[0] + target.position[0]) / 2),
    Math.round((unit.position[1] + target.position[1]) / 2)
  ];
  const incomingMid = estimateIncoming(midpoint, unit.team, state);
  if (incomingMid > incomingNow + 8) {
    hints.push({
      title: 'RISKY ADVANCE',
      details: `Advancing toward ${target.id} increases expected incoming damage from ~${incomingNow} to ~${incomingMid}.`
    });
  }

  if (tileRange(unit.position, target.position) <= unit.attackRange && target.hp <= unit.damage) {
    hints.push({
      title: 'CONFIRMED PICK',
      details: `${target.id} is in kill range this turn (${target.hp} HP <= ${unit.damage} damage).`
    });
  }

  return hints.slice(0, 3);
}

function estimateIncoming(pos: Position, team: string, state: GameState): number {
  let damage = 0;
  for (const enemy of state.units.values()) {
    if (!enemy.alive || enemy.team === team) continue;
    if (tileRange(enemy.position, pos) <= enemy.attackRange) damage += enemy.damage;
  }
  return damage;
}
