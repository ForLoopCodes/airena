import type { GameState, MutableUnit } from '$lib/types/game.js';
import { euclideanDistance, oppositeTeam, tileRange } from '$lib/types/game.js';
import { getVisibleEnemies } from './fogOfWar.js';

export type ActionRiskRow = {
  label: string;
  risk: number;
  reward: number;
  note: string;
};

export function buildActionRiskTable(unit: MutableUnit, state: GameState): ActionRiskRow[] {
  const enemyTowerPos = oppositeTeam(unit.team) === 'A' ? state.map.towerA : state.map.towerB;
  const visibleEnemies = getVisibleEnemies(unit.team, state);
  const incoming = visibleEnemies
    .filter((e) => tileRange(unit.position, e.position) <= 6)
    .reduce((sum, e) => sum + (state.units.get(e.id)?.damage ?? 0), 0);

  const rows: ActionRiskRow[] = [];
  rows.push({
    label: 'MOVE toward objective',
    risk: Math.min(10, Math.round(incoming / 10)),
    reward: Math.min(10, Math.max(3, 10 - Math.round(euclideanDistance(unit.position, enemyTowerPos) / 4))),
    note: 'Advances map control and tower pressure.'
  });

  const attackable = visibleEnemies.filter((e) => tileRange(unit.position, e.position) <= unit.attackRange);
  if (attackable.length) {
    const target = attackable.reduce((a, b) => (a.hp < b.hp ? a : b));
    rows.push({
      label: `ATTACK ${target.id}`,
      risk: Math.min(10, Math.round((incoming + 5) / 10)),
      reward: Math.min(10, Math.max(4, Math.round((unit.damage / Math.max(target.hp, 1)) * 8))),
      note: 'Immediate damage and potential removal of threat.'
    });
  }

  if (tileRange(unit.position, enemyTowerPos) <= unit.attackRange) {
    rows.push({
      label: 'ATTACK enemy_tower',
      risk: Math.min(10, Math.round((incoming + 8) / 10)),
      reward: 10,
      note: 'Direct objective progress.'
    });
  }

  return rows.sort((a, b) => (b.reward - b.risk) - (a.reward - a.risk)).slice(0, 3);
}
