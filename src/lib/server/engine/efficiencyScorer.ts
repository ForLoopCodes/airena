// Scores team efficiency based on actions, damage, objective, and preservation
// Produces weighted 0-100 breakdown for match analytics
import type { GameState, Team } from '$lib/types/game.js';
import type { TurnResolveEvent } from '$lib/types/protocol.js';
import { TOWER_MAX_HP } from '$lib/types/game.js';

export type EfficiencyBreakdown = {
	readonly actionEconomy: number;
	readonly damageEfficiency: number;
	readonly objectiveProgress: number;
	readonly unitPreservation: number;
	readonly total: number;
};

const WEIGHTS = { actionEconomy: 0.3, damageEfficiency: 0.25, objectiveProgress: 0.25, unitPreservation: 0.2 } as const;

export function computeEfficiency(state: GameState, team: Team): EfficiencyBreakdown {
	const actionEconomy = computeActionEconomy(state, team);
	const damageEfficiency = computeDamageEfficiency(state, team);
	const objectiveProgress = Math.round(((TOWER_MAX_HP - (team === 'A' ? state.towers.B : state.towers.A).hp) / TOWER_MAX_HP) * 100);
	const unitPreservation = computeUnitPreservation(state, team);
	return {
		actionEconomy, damageEfficiency, objectiveProgress, unitPreservation,
		total: Math.round(
			actionEconomy * WEIGHTS.actionEconomy + damageEfficiency * WEIGHTS.damageEfficiency +
			objectiveProgress * WEIGHTS.objectiveProgress + unitPreservation * WEIGHTS.unitPreservation
		)
	};
}

function computeActionEconomy(state: GameState, team: Team): number {
	let useful = 0, total = 0;
	for (const event of state.eventLog) {
		if (event.payload.type !== 'turnResolve') continue;
		const resolve = event.payload as TurnResolveEvent;
		const unit = state.units.get(resolve.unitId);
		if (!unit || unit.team !== team) continue;
		total++;
		if (resolve.action.kind !== 'wait') useful++;
	}
	return total === 0 ? 0 : Math.round((useful / total) * 100);
}

function computeDamageEfficiency(state: GameState, team: Team): number {
	let dealt = 0, taken = 0;
	for (const event of state.eventLog) {
		if (event.payload.type !== 'turnResolve') continue;
		const resolve = event.payload as TurnResolveEvent;
		const isTeam = state.units.get(resolve.unitId)?.team === team;

		switch (resolve.action.kind) {
			case 'attack':
				if (isTeam) dealt += resolve.action.damage; else taken += resolve.action.damage;
				break;
			case 'pierce':
				if (resolve.action.damage) {
					if (isTeam) dealt += resolve.action.damage; else taken += resolve.action.damage;
				}
				break;
			case 'rain':
				for (const hit of resolve.action.hits) {
					if (isTeam) { if (hit.isFriendlyFire) taken += hit.damage; else dealt += hit.damage; }
					else if (!hit.isFriendlyFire) taken += hit.damage;
				}
				break;
		}
	}
	return dealt + taken === 0 ? 50 : Math.round((dealt / (dealt + taken)) * 100);
}

function computeUnitPreservation(state: GameState, team: Team): number {
	let totalHp = 0, maxHp = 0;
	for (const unit of state.units.values()) {
		if (unit.team !== team) continue;
		maxHp += unit.maxHp;
		if (unit.alive) totalHp += unit.hp;
	}
	return maxHp === 0 ? 0 : Math.round((totalHp / maxHp) * 100);
}
