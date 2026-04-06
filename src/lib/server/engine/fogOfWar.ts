// Computes per-unit and per-team vision with bush concealment
// Provides visible state queries for prompt building and UI
import type { GameState, MutableUnit, Position, Team, ClientUnit } from '$lib/types/game.js';
import { isInBounds, positionKey, euclideanDistance, TOWER_VISION_RANGE } from '$lib/types/game.js';
import { hasLineOfSight } from './movementResolver.js';

export type UnitVisibleState = {
	readonly visibleAllies: ClientUnit[];
	readonly visibleEnemies: ClientUnit[];
	readonly visibleTerrain: { pos: Position; type: string }[];
	readonly globalRevealActive: boolean;
};

export function computeVisibleTiles(team: Team, state: GameState): Set<string> {
	const visible = new Set<string>();
	for (const unit of state.units.values()) {
		if (unit.team === team && unit.alive)
			addCircularVision(unit.position, unit.visionRange, state, visible);
	}
	addCircularVision(
		team === 'A' ? state.map.towerA : state.map.towerB,
		TOWER_VISION_RANGE, state, visible
	);
	return visible;
}

export function getVisibleEnemies(team: Team, state: GameState): MutableUnit[] {
	if (state.globalRevealActive[team])
		return [...state.units.values()].filter((u) => u.team !== team && u.alive);

	const visibleTiles = computeVisibleTiles(team, state);
	return [...state.units.values()].filter((u) =>
		u.team !== team && u.alive &&
		visibleTiles.has(positionKey(u.position)) &&
		!isHiddenInBush(u, team, state)
	);
}

export function isPositionVisibleToTeam(pos: Position, team: Team, state: GameState): boolean {
	return computeVisibleTiles(team, state).has(positionKey(pos));
}

export function buildUnitVisibleState(unit: MutableUnit, state: GameState): UnitVisibleState {
	const team = unit.team;
	const globalReveal = state.globalRevealActive[team];

	const unitVisible = new Set<string>();
	addCircularVision(unit.position, unit.visionRange, state, unitVisible);
	const effectiveVisible = globalReveal ? getAllTileKeys(state) : unitVisible;

	const visibleAllies: ClientUnit[] = [];
	const visibleEnemies: ClientUnit[] = [];
	const visibleTerrain: { pos: Position; type: string }[] = [];

	for (const u of state.units.values()) {
		if (u.id === unit.id || !u.alive) continue;
		if (!effectiveVisible.has(positionKey(u.position))) continue;

		if (u.team === team) {
			visibleAllies.push(unitToClient(u, state));
		} else if (globalReveal || !isHiddenInBush(u, team, state)) {
			visibleEnemies.push(unitToClient(u, state));
		}
	}

	for (const key of effectiveVisible) {
		const [x, y] = key.split(',').map(Number);
		const tile = state.map.tiles[y]?.[x];
		if (tile && tile.terrain !== 'grass')
			visibleTerrain.push({ pos: [x, y], type: tile.terrain });
	}

	return { visibleAllies, visibleEnemies, visibleTerrain, globalRevealActive: globalReveal };
}

function addCircularVision(center: Position, radius: number, state: GameState, visible: Set<string>): void {
	const [cx, cy] = center;
	for (let dy = -radius; dy <= radius; dy++) {
		for (let dx = -radius; dx <= radius; dx++) {
			const tilePos: Position = [cx + dx, cy + dy];
			if (!isInBounds(tilePos, state.map.width, state.map.height)) continue;
			if (euclideanDistance(center, tilePos) > radius) continue;
			if (hasLineOfSight(center, tilePos, state)) visible.add(positionKey(tilePos));
		}
	}
}

function isHiddenInBush(unit: MutableUnit, observingTeam: Team, state: GameState): boolean {
	if (state.map.tiles[unit.position[1]][unit.position[0]].terrain !== 'bush') return false;

	for (const observer of state.units.values()) {
		if (observer.team === observingTeam && observer.alive &&
			euclideanDistance(observer.position, unit.position) <= 2)
			return false;
	}

	const towerPos = observingTeam === 'A' ? state.map.towerA : state.map.towerB;
	return euclideanDistance(towerPos, unit.position) > TOWER_VISION_RANGE;
}

function unitToClient(unit: MutableUnit, state: GameState): ClientUnit {
	return {
		id: unit.id, name: unit.name, unitClass: unit.unitClass, team: unit.team,
		hp: unit.hp, maxHp: unit.maxHp, position: unit.position,
		alive: unit.alive, cooldownRemaining: state.cooldowns.get(unit.id) ?? 0
	};
}

function getAllTileKeys(state: GameState): Set<string> {
	const keys = new Set<string>();
	for (let y = 0; y < state.map.height; y++)
		for (let x = 0; x < state.map.width; x++)
			keys.add(`${x},${y}`);
	return keys;
}
