// Calculates damage with DEFEND redirect and terrain modifiers
// Handles tower damage separately from unit-vs-unit combat
import type { GameState, Position, Team } from '$lib/types/game.js';
import { ELEVATION_DAMAGE_REDUCTION, TOWER_MAX_HP } from '$lib/types/game.js';

export type DamageResult = {
	readonly finalDamage: number;
	readonly targetHpAfter: number;
	readonly targetDied: boolean;
	readonly wasDefendRedirected: boolean;
	readonly actualTargetId: string;
};

export function calculateDamage(baseDamage: number, targetId: string, state: GameState): DamageResult {
	if (targetId === 'enemy_tower_A' || targetId === 'enemy_tower_B') {
		const tower = targetId === 'enemy_tower_A' ? state.towers.A : state.towers.B;
		tower.hp = Math.max(0, tower.hp - baseDamage);
		return { finalDamage: baseDamage, targetHpAfter: tower.hp, targetDied: tower.hp === 0, wasDefendRedirected: false, actualTargetId: targetId };
	}

	let actualTargetId = targetId;
	let wasDefendRedirected = false;
	const defendingWarriorId = state.activeDefends.get(targetId);

	if (defendingWarriorId) {
		const warrior = state.units.get(defendingWarriorId);
		const target = state.units.get(targetId);
		if (warrior?.alive && target) {
			const dx = Math.abs(warrior.position[0] - target.position[0]);
			const dy = Math.abs(warrior.position[1] - target.position[1]);
			if (Math.sqrt(dx * dx + dy * dy) <= 2) {
				actualTargetId = defendingWarriorId;
				wasDefendRedirected = true;
			}
		}
	}

	const actualTarget = state.units.get(actualTargetId);
	if (!actualTarget?.alive)
		return { finalDamage: 0, targetHpAfter: 0, targetDied: false, wasDefendRedirected, actualTargetId };

	const finalDamage = applyTerrainModifier(baseDamage, actualTarget.position, state);
	actualTarget.hp = Math.max(0, actualTarget.hp - finalDamage);
	if (actualTarget.hp === 0) actualTarget.alive = false;

	return { finalDamage, targetHpAfter: actualTarget.hp, targetDied: actualTarget.hp === 0, wasDefendRedirected, actualTargetId };
}

export function applyTerrainModifier(baseDamage: number, targetPosition: Position, state: GameState): number {
	return state.map.tiles[targetPosition[1]][targetPosition[0]].terrain === 'elevation'
		? Math.floor(baseDamage * ELEVATION_DAMAGE_REDUCTION) : baseDamage;
}

export function dealTowerDamage(tower: Team, damage: number, state: GameState): { finalDamage: number; hpAfter: number } {
	const towerState = tower === 'A' ? state.towers.A : state.towers.B;
	const finalDamage = Math.min(damage, towerState.hp);
	towerState.hp = Math.max(0, towerState.hp - finalDamage);
	return { finalDamage, hpAfter: towerState.hp };
}

export function resolveTowerTarget(attackerTeam: Team): string {
	return attackerTeam === 'A' ? 'enemy_tower_B' : 'enemy_tower_A';
}

export function getTowerHpMax(): number {
	return TOWER_MAX_HP;
}
