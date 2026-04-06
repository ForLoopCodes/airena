// A* pathfinding with terrain costs, elevation, and drop damage
// Includes line-of-sight via Bresenham and movement validation
import type { GameState, MutableUnit, Position } from '$lib/types/game.js';
import type { TerrainEffect } from '$lib/types/protocol.js';
import { isInBounds, positionKey, DROP_DAMAGE } from '$lib/types/game.js';

type PathNode = {
	readonly pos: Position;
	g: number;
	f: number;
	parent: PathNode | null;
};

const DIRS: Position[] = [
	[0, -1], [1, -1], [1, 0], [1, 1],
	[0, 1], [-1, 1], [-1, 0], [-1, -1]
];

export function findPath(
	from: Position,
	to: Position,
	state: GameState,
	unit: MutableUnit,
	maxSteps: number
): { path: Position[]; terrainEffects: TerrainEffect[] } {
	const openSet = new Map<string, PathNode>();
	const closedSet = new Set<string>();
	openSet.set(positionKey(from), { pos: from, g: 0, f: heuristic(from, to), parent: null });

	while (openSet.size > 0) {
		let current: PathNode | null = null;
		for (const node of openSet.values()) {
			if (!current || node.f < current.f) current = node;
		}
		if (!current) break;

		if (current.pos[0] === to[0] && current.pos[1] === to[1])
			return truncatePath(from, reconstructPath(current, from), state, maxSteps);

		openSet.delete(positionKey(current.pos));
		closedSet.add(positionKey(current.pos));

		for (const neighbor of getNeighbors(current.pos, state, unit)) {
			const nKey = positionKey(neighbor.pos);
			if (closedSet.has(nKey)) continue;
			const tentativeG = current.g + neighbor.cost;
			const existing = openSet.get(nKey);
			if (!existing || tentativeG < existing.g) {
				openSet.set(nKey, {
					pos: neighbor.pos, g: tentativeG,
					f: tentativeG + heuristic(neighbor.pos, to), parent: current
				});
			}
		}
	}

	return findPartialPath(from, to, state, unit, maxSteps);
}

function reconstructPath(endNode: PathNode, from: Position): Position[] {
	const path: Position[] = [];
	let node: PathNode | null = endNode;
	while (node && !(node.pos[0] === from[0] && node.pos[1] === from[1])) {
		path.unshift(node.pos);
		node = node.parent;
	}
	return path;
}

function truncatePath(
	from: Position,
	fullPath: Position[],
	state: GameState,
	maxSteps: number
): { path: Position[]; terrainEffects: TerrainEffect[] } {
	const path: Position[] = [];
	const terrainEffects: TerrainEffect[] = [];
	let movementLeft = maxSteps;
	let currentPos = from;

	for (const nextPos of fullPath) {
		const cost = getMovementCost(currentPos, nextPos, state);
		if (cost === Infinity) break;

		if (cost >= maxSteps && path.length === 0) {
			const nextTile = state.map.tiles[nextPos[1]][nextPos[0]];
			const currentTile = state.map.tiles[currentPos[1]][currentPos[0]];
			if ((nextTile.terrain === 'stairs' || nextTile.terrain === 'elevation') &&
				currentTile.elevation < nextTile.elevation) {
				path.push(nextPos);
				terrainEffects.push({ position: nextPos, effect: 'climb' });
			}
			break;
		}

		if (cost > movementLeft) break;

		const curTile = state.map.tiles[currentPos[1]][currentPos[0]];
		const nxtTile = state.map.tiles[nextPos[1]][nextPos[0]];
		if (curTile.elevation > nxtTile.elevation && nxtTile.terrain !== 'stairs')
			terrainEffects.push({ position: nextPos, effect: 'drop_damage', damage: DROP_DAMAGE });

		movementLeft -= cost;
		path.push(nextPos);
		currentPos = nextPos;
	}

	return { path, terrainEffects };
}

function findPartialPath(
	from: Position, to: Position,
	state: GameState, unit: MutableUnit, maxSteps: number
): { path: Position[]; terrainEffects: TerrainEffect[] } {
	const visited = new Set<string>();
	const queue: { pos: Position; cost: number; path: Position[] }[] = [
		{ pos: from, cost: 0, path: [] }
	];
	visited.add(positionKey(from));
	let bestDist = heuristic(from, to);
	let bestPath: Position[] = [];

	while (queue.length > 0) {
		const current = queue.shift()!;
		for (const neighbor of getNeighbors(current.pos, state, unit)) {
			const nKey = positionKey(neighbor.pos);
			if (visited.has(nKey)) continue;
			const newCost = current.cost + neighbor.cost;
			if (newCost > maxSteps) continue;

			visited.add(nKey);
			const newPath = [...current.path, neighbor.pos];
			const dist = heuristic(neighbor.pos, to);
			if (dist < bestDist) {
				bestDist = dist;
				bestPath = newPath;
			}
			queue.push({ pos: neighbor.pos, cost: newCost, path: newPath });
		}
	}

	return truncatePath(from, bestPath, state, maxSteps);
}

function getNeighbors(pos: Position, state: GameState, unit: MutableUnit): { pos: Position; cost: number }[] {
	const results: { pos: Position; cost: number }[] = [];
	for (const [dx, dy] of DIRS) {
		const nPos: Position = [pos[0] + dx, pos[1] + dy];
		if (!isInBounds(nPos, state.map.width, state.map.height)) continue;
		const tile = state.map.tiles[nPos[1]][nPos[0]];
		if (tile.terrain === 'rock' || tile.terrain === 'tree') continue;
		if (isTowerTile(nPos, state)) continue;
		if (hasEnemyUnit(nPos, unit.team, state)) continue;
		results.push({ pos: nPos, cost: getMovementCost(pos, nPos, state) });
	}
	return results;
}

function getMovementCost(from: Position, to: Position, state: GameState): number {
	const fromTile = state.map.tiles[from[1]][from[0]];
	const toTile = state.map.tiles[to[1]][to[0]];
	if (toTile.elevation > fromTile.elevation &&
		(toTile.terrain === 'stairs' || toTile.terrain === 'elevation'))
		return 999;
	return 1;
}

function heuristic(a: Position, b: Position): number {
	return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
}

function hasEnemyUnit(pos: Position, team: string, state: GameState): boolean {
	for (const u of state.units.values())
		if (u.alive && u.team !== team && u.position[0] === pos[0] && u.position[1] === pos[1])
			return true;
	return false;
}

function isTowerTile(pos: Position, state: GameState): boolean {
	return (pos[0] === state.map.towerA[0] && pos[1] === state.map.towerA[1]) ||
		(pos[0] === state.map.towerB[0] && pos[1] === state.map.towerB[1]);
}

export function hasLineOfSight(from: Position, to: Position, state: GameState): boolean {
	const tiles = getLineTiles(from, to);
	for (let i = 1; i < tiles.length - 1; i++) {
		const [tx, ty] = tiles[i];
		if (!isInBounds(tiles[i], state.map.width, state.map.height)) return false;
		const terrain = state.map.tiles[ty][tx].terrain;
		if (terrain === 'rock' || terrain === 'tree') return false;
	}
	return true;
}

export function getLineTiles(from: Position, to: Position): Position[] {
	const tiles: Position[] = [];
	let [x0, y0] = from;
	const [x1, y1] = to;
	const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
	const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
	let err = dx - dy;

	while (true) {
		tiles.push([x0, y0]);
		if (x0 === x1 && y0 === y1) break;
		const e2 = 2 * err;
		if (e2 > -dy) { err -= dy; x0 += sx; }
		if (e2 < dx) { err += dx; y0 += sy; }
	}
	return tiles;
}

export function isValidMoveTarget(unit: MutableUnit, target: Position, state: GameState): boolean {
	if (!isInBounds(target, state.map.width, state.map.height)) return false;
	const tile = state.map.tiles[target[1]][target[0]];
	if (tile.terrain === 'rock' || tile.terrain === 'tree') return false;
	if (isTowerTile(target, state)) return false;
	for (const u of state.units.values())
		if (u.alive && u.position[0] === target[0] && u.position[1] === target[1] &&
			!(target[0] === unit.position[0] && target[1] === unit.position[1]))
			return false;
	return true;
}

export function getEffectiveMoveSpeed(unit: MutableUnit, state: GameState): number {
	if (unit.unitClass === 'scout' &&
		state.map.tiles[unit.position[1]][unit.position[0]].terrain === 'bush')
		return unit.moveSpeed + 1;
	return unit.moveSpeed;
}
