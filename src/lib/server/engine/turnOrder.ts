// Computes turn order by speed with seed-based tiebreaker
// Provides alive unit ID lists for round broadcasting
import type { GameState } from '$lib/types/game.js';

export function computeTurnOrder(state: GameState): string[] {
	const alive = [...state.units.values()].filter((u) => u.alive);
	const tiebreaks = new Map(alive.map((u) => [u.id, seedHash(state.matchSeed, u.id)]));
	const sortBySpeed = (a: (typeof alive)[0], b: (typeof alive)[0]) =>
		a.speed !== b.speed ? b.speed - a.speed : (tiebreaks.get(a.id) ?? 0) - (tiebreaks.get(b.id) ?? 0);

	const teamA = alive.filter((u) => u.team === 'A').sort(sortBySpeed);
	const teamB = alive.filter((u) => u.team === 'B').sort(sortBySpeed);

	const result: string[] = [];
	const maxLen = Math.max(teamA.length, teamB.length);
	for (let i = 0; i < maxLen; i++) {
		if (i < teamA.length) result.push(teamA[i].id);
		if (i < teamB.length) result.push(teamB[i].id);
	}
	return result;
}

export function getAliveUnitIds(state: GameState): string[] {
	return [...state.units.values()].filter((u) => u.alive).map((u) => u.id);
}

function seedHash(seed: number, id: string): number {
	let hash = seed;
	for (let i = 0; i < id.length; i++)
		hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
	return hash;
}
