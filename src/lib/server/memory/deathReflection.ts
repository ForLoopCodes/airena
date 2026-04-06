// Generates enriched death reflections with strategic lessons
// Creates victory notes for surviving units after match end
import type { GameState, MutableUnit, UnitMemoryEntry } from '$lib/types/game.js';
import type { UnitDeathEvent } from '$lib/types/protocol.js';
import { euclideanDistance } from '$lib/types/game.js';
import { addMemoryEntry } from './unitMemory.js';

export function generateDeathReflections(
	state: GameState,
	unitSlotMapping: Map<string, string>
): void {
	const now = new Date().toISOString();

	for (const unit of state.units.values()) {
		const slotId = unitSlotMapping.get(unit.id);
		if (!slotId) continue;
		const context = buildMemoryContext(state, unit.team);
		const tags = unit.alive
			? ['victory', 'survival', unit.unitClass, `team_${unit.team.toLowerCase()}`]
			: ['death', 'reflection', unit.unitClass, `team_${unit.team.toLowerCase()}`];

		addMemoryEntry(slotId, {
			matchId: state.matchId,
			round: state.round,
			event: unit.alive ? 'victory' : 'death',
			content: unit.alive ? buildVictoryNote(unit, state) : buildDeathReflection(unit, state),
			createdAt: now,
			tags,
			context
		});
	}
}

function buildDeathReflection(unit: MutableUnit, state: GameState): string {
	const deathEvent = state.eventLog.find(
		(e) => e.payload.type === 'unitDeath' && (e.payload as UnitDeathEvent).unitId === unit.id
	);

	const killerId = deathEvent ? (deathEvent.payload as UnitDeathEvent).killerUnitId : null;
	const killerUnit = killerId ? state.units.get(killerId) : null;
	const killerDesc = killerUnit
		? `${killerUnit.unitClass} (${killerUnit.team === unit.team ? 'friendly fire' : 'enemy'})`
		: 'environment';

	const matchResult = state.winner === unit.team ? 'team won' : state.winner === 'draw' ? 'draw' : 'team lost';

	const allies = [...state.units.values()]
		.filter((u) => u.team === unit.team && u.id !== unit.id && u.alive);
	const nearestAllyDist = allies.length > 0
		? Math.min(...allies.map((a) => euclideanDistance(unit.position, a.position)))
		: Infinity;
	const monk = allies.find((a) => a.unitClass === 'monk');

	let reflection = `Died R${state.round} to ${killerDesc} at [${unit.position}]. `;

	if (nearestAllyDist > 6) {
		reflection += `Overextended — ${Math.round(nearestAllyDist)} tiles from nearest ally. Stay closer to team. `;
	}

	if (monk && euclideanDistance(unit.position, monk.position) > 2) {
		reflection += `Monk was ${Math.round(euclideanDistance(unit.position, monk.position))} tiles away — out of heal range. Stay within 2 tiles. `;
	}

	if (killerUnit?.unitClass === 'lancer') {
		reflection += 'Lancers PIERCE 8-tile threat range — maintain distance or use cover. ';
	}
	if (killerUnit?.unitClass === 'archer') {
		reflection += 'Archers have 4-tile range — close distance fast or use rocks for cover. ';
	}

	reflection += `Result: ${matchResult}.`;
	return reflection;
}

function buildVictoryNote(unit: MutableUnit, state: GameState): string {
	const matchResult = state.winner === unit.team ? 'team won' : state.winner === 'draw' ? 'draw' : 'team lost';
	return `Survived R${state.round} at ${Math.round((unit.hp / unit.maxHp) * 100)}% HP (${unit.hp}/${unit.maxHp}). Pos:[${unit.position}]. ${matchResult}.`;
}

function buildMemoryContext(state: GameState, team: MutableUnit['team']): UnitMemoryEntry['context'] {
	const enemyTeam = team === 'A' ? 'B' : 'A';
	const enemyComp = [...state.units.values()]
		.filter((unit) => unit.team === enemyTeam)
		.reduce<Record<string, number>>((acc, unit) => {
			acc[unit.unitClass] = (acc[unit.unitClass] ?? 0) + 1;
			return acc;
		}, {});
	const comp = Object.entries(enemyComp)
		.sort((a, b) => a[0].localeCompare(b[0]))
		.map(([unitClass, count]) => `${unitClass}:${count}`)
		.join(',');
	const dx = state.map.towerB[0] - state.map.towerA[0];
	const dy = state.map.towerB[1] - state.map.towerA[1];
	const laneShape = Math.abs(dx) > Math.abs(dy) * 1.5
		? 'horizontal'
		: Math.abs(dy) > Math.abs(dx) * 1.5
			? 'vertical'
			: 'diagonal';
	const matchId = state.matchId.toLowerCase();
	return {
		enemyComp: comp || 'unknown',
		mapShape: `${state.map.width}x${state.map.height}-${laneShape}`,
		matchType: matchId.includes('tutorial') ? 'tutorial' : matchId.includes('test') ? 'test' : matchId.includes('quick') ? 'quick_play' : 'ranked'
	};
}
