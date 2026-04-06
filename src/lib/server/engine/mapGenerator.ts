import type { MapState, Position, TerrainTile, TerrainType } from '$lib/types/game.js';
import {
	MAP_SIZE,
	MIN_TOWER_DISTANCE,
	TOWER_CLEAR_RADIUS,
	euclideanDistance,
	isInBounds,
	positionKey
} from '$lib/types/game.js';

// ── Seeded RNG ───────────────────────────────────────────────────

type Rng = () => number; // Returns 0-1

function createRng(seed: number): Rng {
	let state = seed;
	return () => {
		state = (state * 1664525 + 1013904223) & 0xffffffff;
		return (state >>> 0) / 0xffffffff;
	};
}

function randInt(rng: Rng, min: number, max: number): number {
	return Math.floor(rng() * (max - min + 1)) + min;
}

// ── Map Generation ───────────────────────────────────────────────

export function generateMap(seed: number): MapState {
	const rng = createRng(seed);
	const MAX_ATTEMPTS = 50;

	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		const result = tryGenerateMap(rng);
		if (result) return result;
	}

	// Fallback: generate flat map with only towers
	return generateFlatMap(rng);
}

function tryGenerateMap(rng: Rng): MapState | null {
	// Step 1: Initialize flat grass
	const tiles: TerrainTile[][] = [];
	for (let y = 0; y < MAP_SIZE; y++) {
		const row: TerrainTile[] = [];
		for (let x = 0; x < MAP_SIZE; x++) {
			row.push({ terrain: 'grass', elevation: 0 });
		}
		tiles.push(row);
	}

	// Step 2: Place towers
	const towerA = placeTower(rng);
	let towerB: Position;
	let attempts = 0;
	do {
		towerB = placeTower(rng);
		attempts++;
		if (attempts > 100) return null;
	} while (euclideanDistance(towerA, towerB) < MIN_TOWER_DISTANCE);

	// Step 3: Clear tower areas (3-tile radius = flat grass)
	clearRadius(tiles, towerA, TOWER_CLEAR_RADIUS);
	clearRadius(tiles, towerB, TOWER_CLEAR_RADIUS);

	// Step 4: Generate elevation plateaus (always 2)
	for (let i = 0; i < 2; i++) {
		generatePlateau(rng, tiles, towerA, towerB);
	}

	// Step 4b: Scatter decorations on elevated tiles
	generateElevatedDecorations(rng, tiles, towerA, towerB);

	// Step 5: Generate bush clusters (8-14)
	const bushCount = randInt(rng, 16, 24);
	for (let i = 0; i < bushCount; i++) {
		generateBushCluster(rng, tiles, towerA, towerB);
	}

	// Step 6: Generate rock formations (10-16)
	const rockCount = randInt(rng, 10, 16);
	for (let i = 0; i < rockCount; i++) {
		generateRockFormation(rng, tiles, towerA, towerB);
	}

	// Step 6b: Generate tree clusters — mix of small, medium, and large
	const smallTreeCount = randInt(rng, 4, 7);
	for (let i = 0; i < smallTreeCount; i++) {
		generateTreeCluster(rng, tiles, towerA, towerB, 3, 5);
	}
	const medTreeCount = randInt(rng, 2, 4);
	for (let i = 0; i < medTreeCount; i++) {
		generateTreeCluster(rng, tiles, towerA, towerB, 5, 8);
	}
	const largeTreeCount = randInt(rng, 1, 3);
	for (let i = 0; i < largeTreeCount; i++) {
		generateTreeCluster(rng, tiles, towerA, towerB, 8, 14);
	}

	// Step 6c: Scatter lone trees across the map
	const loneTreeCount = randInt(rng, 8, 14);
	for (let i = 0; i < loneTreeCount; i++) {
		const x = randInt(rng, 2, MAP_SIZE - 3);
		const y = randInt(rng, 2, MAP_SIZE - 3);
		if (tiles[y][x].terrain !== 'grass') continue;
		if (isNearTower([x, y], towerA, towerB, TOWER_CLEAR_RADIUS + 2)) continue;
		if (isNearStairs([x, y], tiles)) continue;
		if (isOnCliffFace([x, y], tiles)) continue;
		tiles[y][x] = { terrain: 'tree', elevation: 0 };
	}

	const map: MapState = {
		width: MAP_SIZE,
		height: MAP_SIZE,
		tiles,
		towerA,
		towerB
	};

	// Step 7: Validate pathfinding
	if (!hasPath(map, towerA, towerB)) return null;

	return map;
}

function placeTower(rng: Rng): Position {
	const margin = 3;
	const x = randInt(rng, margin, MAP_SIZE - margin - 1);
	const y = randInt(rng, margin, MAP_SIZE - margin - 1);
	return [x, y];
}

function clearRadius(tiles: TerrainTile[][], center: Position, radius: number): void {
	for (let dy = -radius; dy <= radius; dy++) {
		for (let dx = -radius; dx <= radius; dx++) {
			const x = center[0] + dx;
			const y = center[1] + dy;
			if (x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE) {
				if (euclideanDistance(center, [x, y]) <= radius) {
					tiles[y][x] = { terrain: 'grass', elevation: 0 };
				}
			}
		}
	}
}

function isNearTower(pos: Position, towerA: Position, towerB: Position, radius: number): boolean {
	return euclideanDistance(pos, towerA) <= radius || euclideanDistance(pos, towerB) <= radius;
}

function isOnCliffFace(pos: Position, tiles: TerrainTile[][]): boolean {
	return pos[1] > 0 && tiles[pos[1] - 1][pos[0]].elevation > 0;
}

const STAIR_CLEAR_RADIUS = 2;

function isNearStairs(pos: Position, tiles: TerrainTile[][]): boolean {
	for (let dy = -STAIR_CLEAR_RADIUS; dy <= STAIR_CLEAR_RADIUS; dy++) {
		for (let dx = -STAIR_CLEAR_RADIUS; dx <= STAIR_CLEAR_RADIUS; dx++) {
			const nx = pos[0] + dx;
			const ny = pos[1] + dy;
			if (nx < 0 || nx >= MAP_SIZE || ny < 0 || ny >= MAP_SIZE) continue;
			if (tiles[ny][nx].terrain === 'stairs') return true;
		}
	}
	return false;
}

// ── Elevation Plateaus ───────────────────────────────────────────

function generatePlateauMask(rng: Rng, w: number, h: number): boolean[][] {
	const mask: boolean[][] = Array.from({ length: h }, () => Array(w).fill(false) as boolean[]);

	const compound = rng() < 0.5;

	if (!compound) {
		// Plain rectangle
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y][x] = true;
	} else {
		// Two overlapping rectangles creating a stepped shape
		const horizontal = rng() < 0.5;

		if (horizontal) {
			// Top: full width, Bottom: narrower with offset
			const splitY = randInt(rng, Math.floor(h * 0.3), Math.floor(h * 0.7));
			const narrowW = randInt(rng, Math.ceil(w * 0.5), w - 1);
			const offsetX = randInt(rng, 0, w - narrowW);

			for (let y = 0; y < h; y++) {
				for (let x = 0; x < w; x++) {
					if (y < splitY) {
						mask[y][x] = true;
					} else {
						mask[y][x] = x >= offsetX && x < offsetX + narrowW;
					}
				}
			}
		} else {
			// Left: full height, Right: shorter with offset
			const splitX = randInt(rng, Math.floor(w * 0.3), Math.floor(w * 0.7));
			const narrowH = randInt(rng, Math.ceil(h * 0.5), h - 1);
			const offsetY = randInt(rng, 0, h - narrowH);

			for (let y = 0; y < h; y++) {
				for (let x = 0; x < w; x++) {
					if (x < splitX) {
						mask[y][x] = true;
					} else {
						mask[y][x] = y >= offsetY && y < offsetY + narrowH;
					}
				}
			}
		}
	}

	return mask;
}

function generatePlateau(
	rng: Rng,
	tiles: TerrainTile[][],
	towerA: Position,
	towerB: Position
): void {
	const margin = 2;

	for (let attempt = 0; attempt < 20; attempt++) {
		const w = randInt(rng, 5, 10);
		const h = randInt(rng, 4, 8);
		const x1 = randInt(rng, margin, MAP_SIZE - w - margin);
		const y1 = randInt(rng, margin, MAP_SIZE - h - margin);

		const mask = generatePlateauMask(rng, w, h);

		// Check no filled tile is near a tower
		let tooClose = false;
		for (let dy = 0; dy < h && !tooClose; dy++) {
			for (let dx = 0; dx < w && !tooClose; dx++) {
				if (!mask[dy][dx]) continue;
				if (isNearTower([x1 + dx, y1 + dy], towerA, towerB, TOWER_CLEAR_RADIUS + 2)) {
					tooClose = true;
				}
			}
		}
		if (tooClose) continue;

		// Success — place this plateau
		placePlateau(rng, tiles, mask, x1, y1, w, h);
		return;
	}
}

function placePlateau(
	rng: Rng,
	tiles: TerrainTile[][],
	mask: boolean[][],
	x1: number,
	y1: number,
	w: number,
	h: number
): void {
	// Fill the shape with elevation
	for (let dy = 0; dy < h; dy++) {
		for (let dx = 0; dx < w; dx++) {
			if (!mask[dy][dx]) continue;
			tiles[y1 + dy][x1 + dx] = { terrain: 'elevation', elevation: 1 };
		}
	}

	// Find stair positions: one tile OUTSIDE the leftmost/rightmost filled tiles on the middle row
	const midRow = Math.floor(h / 2);
	let leftX = -1;
	let rightX = -1;
	for (let dx = 0; dx < w; dx++) {
		if (mask[midRow][dx]) {
			if (leftX === -1) leftX = dx;
			rightX = dx;
		}
	}

	if (leftX === -1) return; // degenerate shape

	// Always place stairs on both left and right sides
	const stairLeftCol = x1 + leftX - 1;
	if (stairLeftCol >= 0 && tiles[y1 + midRow][stairLeftCol].terrain === 'grass') {
		tiles[y1 + midRow][stairLeftCol] = { terrain: 'stairs', elevation: 0 };
	}

	const stairRightCol = x1 + rightX + 1;
	if (stairRightCol < MAP_SIZE && tiles[y1 + midRow][stairRightCol].terrain === 'grass') {
		tiles[y1 + midRow][stairRightCol] = { terrain: 'stairs', elevation: 0 };
	}
}

// ── Elevated Decorations ─────────────────────────────────────────

function generateElevatedDecorations(
	rng: Rng,
	tiles: TerrainTile[][],
	towerA: Position,
	towerB: Position
): void {
	// Collect interior elevation tiles (not on the edge of the plateau)
	const interiorTiles: Position[] = [];
	for (let y = 0; y < MAP_SIZE; y++) {
		for (let x = 0; x < MAP_SIZE; x++) {
			if (tiles[y][x].terrain !== 'elevation') continue;

			// Check all 4 neighbors are also elevated
			const dirs: Position[] = [
				[0, -1],
				[1, 0],
				[0, 1],
				[-1, 0]
			];
			let isInterior = true;
			for (const [dx, dy] of dirs) {
				const nx = x + dx;
				const ny = y + dy;
				if (nx < 0 || nx >= MAP_SIZE || ny < 0 || ny >= MAP_SIZE) {
					isInterior = false;
					break;
				}
				if (tiles[ny][nx].elevation === 0) {
					isInterior = false;
					break;
				}
			}
			if (isInterior) interiorTiles.push([x, y]);
		}
	}

	if (interiorTiles.length === 0) return;

	// Shuffle interior tiles
	for (let i = interiorTiles.length - 1; i > 0; i--) {
		const j = randInt(rng, 0, i);
		[interiorTiles[i], interiorTiles[j]] = [interiorTiles[j], interiorTiles[i]];
	}

	// Place decorations on ~30% of interior tiles
	const count = Math.max(1, Math.floor(interiorTiles.length * 0.3));
	const terrains: TerrainType[] = ['tree', 'tree', 'bush', 'rock'];

	for (let i = 0; i < count && i < interiorTiles.length; i++) {
		const [x, y] = interiorTiles[i];
		if (isNearTower([x, y], towerA, towerB, TOWER_CLEAR_RADIUS + 1)) continue;
		const terrain = terrains[randInt(rng, 0, terrains.length - 1)];
		tiles[y][x] = { terrain, elevation: 1 };
	}
}

// ── Bush Clusters ────────────────────────────────────────────────

function generateBushCluster(
	rng: Rng,
	tiles: TerrainTile[][],
	towerA: Position,
	towerB: Position
): void {
	const cx = randInt(rng, 2, MAP_SIZE - 3);
	const cy = randInt(rng, 2, MAP_SIZE - 3);
	const center: Position = [cx, cy];

	if (isNearTower(center, towerA, towerB, TOWER_CLEAR_RADIUS + 1)) return;

	const size = randInt(rng, 2, 6);
	const visited = new Set<string>();
	const queue: Position[] = [center];
	visited.add(positionKey(center));
	let placed = 0;

	while (placed < size && queue.length > 0) {
		const idx = randInt(rng, 0, queue.length - 1);
		const pos = queue[idx];
		queue.splice(idx, 1);

		if (!isInBounds(pos, MAP_SIZE, MAP_SIZE)) continue;
		if (isNearTower(pos, towerA, towerB, TOWER_CLEAR_RADIUS + 1)) continue;
		if (tiles[pos[1]][pos[0]].terrain !== 'grass') continue;
		if (isOnCliffFace(pos, tiles)) continue;
		if (isNearStairs(pos, tiles)) continue;

		tiles[pos[1]][pos[0]] = { terrain: 'bush', elevation: 0 };
		placed++;

		const dirs: Position[] = [
			[0, -1],
			[1, 0],
			[0, 1],
			[-1, 0]
		];
		for (const [dx, dy] of dirs) {
			const np: Position = [pos[0] + dx, pos[1] + dy];
			if (!visited.has(positionKey(np))) {
				visited.add(positionKey(np));
				queue.push(np);
			}
		}
	}
}

// ── Rock Formations ──────────────────────────────────────────────

function generateRockFormation(
	rng: Rng,
	tiles: TerrainTile[][],
	towerA: Position,
	towerB: Position
): void {
	const cx = randInt(rng, 2, MAP_SIZE - 3);
	const cy = randInt(rng, 2, MAP_SIZE - 3);
	const center: Position = [cx, cy];

	if (isNearTower(center, towerA, towerB, TOWER_CLEAR_RADIUS + 1)) return;

	const size = randInt(rng, 1, 3);
	const visited = new Set<string>();
	const queue: Position[] = [center];
	visited.add(positionKey(center));
	let placed = 0;

	while (placed < size && queue.length > 0) {
		const idx = randInt(rng, 0, queue.length - 1);
		const pos = queue[idx];
		queue.splice(idx, 1);

		if (!isInBounds(pos, MAP_SIZE, MAP_SIZE)) continue;
		if (isNearTower(pos, towerA, towerB, TOWER_CLEAR_RADIUS + 1)) continue;
		if (tiles[pos[1]][pos[0]].terrain !== 'grass') continue;
		if (isNearStairs(pos, tiles)) continue;

		tiles[pos[1]][pos[0]] = { terrain: 'rock', elevation: 0 };
		placed++;

		const dirs: Position[] = [
			[0, -1],
			[1, 0],
			[0, 1],
			[-1, 0]
		];
		for (const [dx, dy] of dirs) {
			const np: Position = [pos[0] + dx, pos[1] + dy];
			if (!visited.has(positionKey(np))) {
				visited.add(positionKey(np));
				queue.push(np);
			}
		}
	}
}

// ── Tree Clusters ────────────────────────────────────────────────

function generateTreeCluster(
	rng: Rng,
	tiles: TerrainTile[][],
	towerA: Position,
	towerB: Position,
	minSize = 3,
	maxSize = 7
): void {
	const cx = randInt(rng, 3, MAP_SIZE - 4);
	const cy = randInt(rng, 3, MAP_SIZE - 4);
	const center: Position = [cx, cy];

	if (isNearTower(center, towerA, towerB, TOWER_CLEAR_RADIUS + 2)) return;

	const size = randInt(rng, minSize, maxSize);
	const visited = new Set<string>();
	const queue: Position[] = [center];
	visited.add(positionKey(center));
	let placed = 0;

	while (placed < size && queue.length > 0) {
		const idx = randInt(rng, 0, queue.length - 1);
		const pos = queue[idx];
		queue.splice(idx, 1);

		if (!isInBounds(pos, MAP_SIZE, MAP_SIZE)) continue;
		if (isNearTower(pos, towerA, towerB, TOWER_CLEAR_RADIUS + 2)) continue;
		if (tiles[pos[1]][pos[0]].terrain !== 'grass') continue;
		if (isNearStairs(pos, tiles)) continue;
		if (isOnCliffFace(pos, tiles)) continue;

		tiles[pos[1]][pos[0]] = { terrain: 'tree', elevation: 0 };
		placed++;

		const dirs: Position[] = [
			[0, -1],
			[1, 0],
			[0, 1],
			[-1, 0]
		];
		for (const [dx, dy] of dirs) {
			const np: Position = [pos[0] + dx, pos[1] + dy];
			if (!visited.has(positionKey(np))) {
				visited.add(positionKey(np));
				queue.push(np);
			}
		}
	}
}

// ── Path Validation (BFS) ────────────────────────────────────────

function hasPath(map: MapState, from: Position, to: Position): boolean {
	const visited = new Set<string>();
	const queue: Position[] = [from];
	visited.add(positionKey(from));

	while (queue.length > 0) {
		const pos = queue.shift()!;
		if (pos[0] === to[0] && pos[1] === to[1]) return true;

		const dirs: Position[] = [
			[0, -1],
			[1, -1],
			[1, 0],
			[1, 1],
			[0, 1],
			[-1, 1],
			[-1, 0],
			[-1, -1]
		];

		for (const [dx, dy] of dirs) {
			const np: Position = [pos[0] + dx, pos[1] + dy];
			const key = positionKey(np);
			if (visited.has(key)) continue;
			if (!isInBounds(np, map.width, map.height)) continue;
			if (map.tiles[np[1]][np[0]].terrain === 'rock') continue;
			if (map.tiles[np[1]][np[0]].terrain === 'tree') continue;

			visited.add(key);
			queue.push(np);
		}
	}

	return false;
}

// ── Unit Spawning ────────────────────────────────────────────────

export function getSpawnPositions(
	towerPos: Position,
	count: number,
	map: MapState,
	occupiedPositions: Set<string>
): Position[] {
	const MIN_TOWER_DISTANCE = 4;
	const MIN_UNIT_SEPARATION = 2;

	// Find the closest unoccupied flat tiles to the tower
	type Candidate = { pos: Position; dist: number };
	const candidates: Candidate[] = [];

	for (let y = 0; y < map.height; y++) {
		for (let x = 0; x < map.width; x++) {
			const pos: Position = [x, y];
			const key = positionKey(pos);
			if (occupiedPositions.has(key)) continue;
			if (pos[0] === towerPos[0] && pos[1] === towerPos[1]) continue;

			const tile = map.tiles[y][x];
			if (tile.terrain !== 'grass') continue;

			const dist = euclideanDistance(towerPos, pos);
			if (dist < MIN_TOWER_DISTANCE) continue;
			candidates.push({ pos, dist });
		}
	}

	candidates.sort((a, b) => a.dist - b.dist);

	const spawns: Position[] = [];
	for (const candidate of candidates) {
		if (spawns.length >= count) break;
		const tooCloseToExisting = spawns.some(
			(existing) => euclideanDistance(existing, candidate.pos) < MIN_UNIT_SEPARATION
		);
		if (tooCloseToExisting) continue;
		spawns.push(candidate.pos);
		occupiedPositions.add(positionKey(candidate.pos));
	}

	if (spawns.length < count) {
		for (const candidate of candidates) {
			if (spawns.length >= count) break;
			const key = positionKey(candidate.pos);
			if (occupiedPositions.has(key)) continue;
			spawns.push(candidate.pos);
			occupiedPositions.add(key);
		}
	}

	return spawns;
}

// ── Fallback Map ─────────────────────────────────────────────────

function generateFlatMap(rng: Rng): MapState {
	const tiles: TerrainTile[][] = [];
	for (let y = 0; y < MAP_SIZE; y++) {
		const row: TerrainTile[] = [];
		for (let x = 0; x < MAP_SIZE; x++) {
			row.push({ terrain: 'grass', elevation: 0 });
		}
		tiles.push(row);
	}

	return {
		width: MAP_SIZE,
		height: MAP_SIZE,
		tiles,
		towerA: [3, 28],
		towerB: [28, 3]
	};
}
