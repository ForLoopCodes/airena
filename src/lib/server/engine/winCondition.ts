// Checks win conditions: tower destruction and timeout tiebreakers
// Returns winner and condition type for match resolution
import type { GameState, Team } from '$lib/types/game.js';
import { MAX_ROUNDS } from '$lib/types/game.js';

export type WinResult = {
	readonly winner: Team | 'draw';
	readonly winCondition:
		| 'tower_destroyed'
		| 'timeout_tower_hp'
		| 'timeout_unit_hp'
		| 'draw'
		| 'forfeit';
};

export function checkTowerDestruction(state: GameState): WinResult | null {
	if (state.towers.A.hp <= 0) return { winner: 'B', winCondition: 'tower_destroyed' };
	if (state.towers.B.hp <= 0) return { winner: 'A', winCondition: 'tower_destroyed' };
	return null;
}

export function checkTimeoutCondition(state: GameState): WinResult | null {
	if (state.round < MAX_ROUNDS) return null;
	if (state.towers.A.hp !== state.towers.B.hp)
		return {
			winner: state.towers.A.hp > state.towers.B.hp ? 'A' : 'B',
			winCondition: 'timeout_tower_hp'
		};

	const hpA = getTeamHp(state, 'A'),
		hpB = getTeamHp(state, 'B');
	if (hpA !== hpB) return { winner: hpA > hpB ? 'A' : 'B', winCondition: 'timeout_unit_hp' };

	return { winner: 'draw', winCondition: 'draw' };
}

function getTeamHp(state: GameState, team: Team): number {
	let total = 0;
	for (const u of state.units.values()) if (u.team === team && u.alive) total += u.hp;
	return total;
}
