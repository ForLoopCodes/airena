import type { TileMapData, TileId, DecorationSprite, SceneRenderData } from './types';
import type { MapState } from '$lib/types/game';
import { createAnimation } from './spriteAnimator';

export function generateGrassMap(width = 32, height = 32): TileMapData {
	const tiles: TileId[][] = [];

	for (let row = 0; row < height; row++) {
		const rowTiles: TileId[] = [];
		for (let col = 0; col < width; col++) {
			rowTiles.push(resolveGrassTile(col, row, width, height));
		}
		tiles.push(rowTiles);
	}

	return { width, height, tiles };
}

function resolveGrassTile(col: number, row: number, width: number, height: number): TileId {
	const isTop = row === 0;
	const isBottom = row === height - 1;
	const isLeft = col === 0;
	const isRight = col === width - 1;

	if (isTop && isLeft) return 'grass:tl';
	if (isTop && isRight) return 'grass:tr';
	if (isBottom && isLeft) return 'grass:bl';
	if (isBottom && isRight) return 'grass:br';
	if (isTop) return 'grass:top';
	if (isBottom) return 'grass:bottom';
	if (isLeft) return 'grass:left';
	if (isRight) return 'grass:right';
	return 'grass:mid';
}

export function getTileAt(map: TileMapData, col: number, row: number): TileId | undefined {
	if (row < 0 || row >= map.height || col < 0 || col >= map.width) return undefined;
	return map.tiles[row][col];
}

// ── Seeded random helper ─────────────────────────────────────────

function seededRandom(x: number, y: number, seed: number): number {
	let hash = (x * 73856093) ^ (y * 19349663) ^ (seed * 83492791);
	hash = ((hash >>> 0) * 2654435761) >>> 0;
	return (hash & 0xffff) / 0xffff;
}

function seededVariant(x: number, y: number, seed: number, count: number): number {
	return Math.floor(seededRandom(x, y, seed) * count) + 1;
}

// ── Scene builder ────────────────────────────────────────────────

function isElevated(map: MapState, col: number, row: number): boolean {
	if (col < 0 || col >= map.width || row < 0 || row >= map.height) return false;
	const t = map.tiles[row][col];
	return t.elevation > 0 || t.terrain === 'stairs';
}

function resolveElevationTile(map: MapState, col: number, row: number): TileId {
	const up = !isElevated(map, col, row - 1);
	const down = !isElevated(map, col, row + 1);
	const left = !isElevated(map, col - 1, row);
	const right = !isElevated(map, col + 1, row);

	if (up && left) return 'elevation:tl';
	if (up && right) return 'elevation:tr';
	if (down && left) return 'elevation:bl';
	if (down && right) return 'elevation:br';
	if (up) return 'elevation:top';
	if (down) return 'elevation:bottom';
	if (left) return 'elevation:left';
	if (right) return 'elevation:right';
	return 'elevation:mid';
}

function resolveCliffVariant(map: MapState, col: number, row: number): TileId {
	const leftElev = isElevated(map, col - 1, row - 1);
	const rightElev = isElevated(map, col + 1, row - 1);

	if (!leftElev && rightElev) return 'cliff:left';
	if (leftElev && !rightElev) return 'cliff:right';
	return 'cliff:mid';
}

function resolveStairDirection(map: MapState, col: number, row: number): 'left' | 'right' {
	const leftElev = isElevated(map, col - 1, row);
	if (leftElev) return 'left';
	return 'right';
}

// ── Tree breed clustering ────────────────────────────────────────

function buildTreeClusterVariants(map: MapState, seed: number): Map<string, number> {
	const variantMap = new Map<string, number>();
	const visited = new Set<string>();

	for (let row = 0; row < map.height; row++) {
		for (let col = 0; col < map.width; col++) {
			const key = `${col},${row}`;
			if (visited.has(key)) continue;
			if (map.tiles[row][col].terrain !== 'tree') continue;

			// BFS flood-fill to find connected tree cluster
			const cluster: Array<[number, number]> = [];
			const queue: Array<[number, number]> = [[col, row]];
			visited.add(key);

			while (queue.length > 0) {
				const [cx, cy] = queue.shift()!;
				cluster.push([cx, cy]);

				const dirs: Array<[number, number]> = [
					[0, -1],
					[1, 0],
					[0, 1],
					[-1, 0]
				];
				for (const [dx, dy] of dirs) {
					const nx = cx + dx;
					const ny = cy + dy;
					const nk = `${nx},${ny}`;
					if (visited.has(nk)) continue;
					if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) continue;
					if (map.tiles[ny][nx].terrain !== 'tree') continue;
					visited.add(nk);
					queue.push([nx, ny]);
				}
			}

			// Pick breed from the first tile's seeded random: 50/50 conifer vs deciduous
			const breedRand = seededRandom(cluster[0][0], cluster[0][1], seed);
			const isConifer = breedRand < 0.5;
			// Alternate sub-variants within breed for visual diversity
			for (let i = 0; i < cluster.length; i++) {
				const [tx, ty] = cluster[i];
				const variant = isConifer ? (i % 2 === 0 ? 1 : 2) : i % 2 === 0 ? 3 : 4;
				variantMap.set(`${tx},${ty}`, variant);
			}
		}
	}

	return variantMap;
}

const TILE_SIZE = 64;

export function buildSceneFromMapState(map: MapState, seed: number): SceneRenderData {
	const { width, height } = map;
	const groundTiles: TileId[][] = [];
	const elevationTiles: TileId[][] = [];
	const decorations: DecorationSprite[] = [];

	// Build ground + elevation overlay layers
	for (let row = 0; row < height; row++) {
		const groundRow: TileId[] = [];
		const elevRow: TileId[] = [];
		for (let col = 0; col < width; col++) {
			groundRow.push(resolveGrassTile(col, row, width, height));

			const tile = map.tiles[row][col];
			if (tile.elevation > 0 && tile.terrain !== 'stairs') {
				elevRow.push(resolveElevationTile(map, col, row));
			} else {
				elevRow.push('');
			}
		}
		groundTiles.push(groundRow);
		elevationTiles.push(elevRow);
	}

	const groundMap: TileMapData = { width, height, tiles: groundTiles };
	const elevationOverlay: TileMapData = { width, height, tiles: elevationTiles };

	// Precompute tree cluster variants for breed consistency
	const treeVariants = buildTreeClusterVariants(map, seed);

	// Build decoration sprites
	for (let row = 0; row < height; row++) {
		for (let col = 0; col < width; col++) {
			const tile = map.tiles[row][col];
			const px = col * TILE_SIZE;
			const py = row * TILE_SIZE;

			// Cliff faces: elevated tile with non-elevated tile to south
			if (tile.elevation > 0 && tile.terrain !== 'stairs') {
				if (row + 1 < height && !isElevated(map, col, row + 1)) {
					const cliffVariant = resolveCliffVariant(map, col, row);
					decorations.push({
						tileId: cliffVariant,
						x: px,
						y: (row + 1) * TILE_SIZE,
						width: TILE_SIZE,
						height: TILE_SIZE,
						sortY: (row + 1) * TILE_SIZE + TILE_SIZE
					});
				}
			}

			// Stairs
			if (tile.terrain === 'stairs') {
				const dir = resolveStairDirection(map, col, row);
				const stairAtlas = dir === 'left' ? 'stairsLeft' : 'stairsRight';
				decorations.push({
					tileId: `${stairAtlas}:default`,
					x: px,
					y: py,
					width: TILE_SIZE,
					height: TILE_SIZE * 2,
					sortY: py + TILE_SIZE * 2
				});
			}

			// Rocks (static, 64x64)
			if (tile.terrain === 'rock') {
				const variant = seededVariant(col, row, seed, 4);
				decorations.push({
					tileId: `rock${variant}:0`,
					x: px,
					y: py,
					width: TILE_SIZE,
					height: TILE_SIZE,
					sortY: py + TILE_SIZE
				});
			}

			// Bushes (animated, 128x128 centered on tile)
			if (tile.terrain === 'bush') {
				const variant = seededVariant(col, row, seed, 4);
				const bushSize = TILE_SIZE * 2;
				decorations.push({
					animation: createAnimation(`bush${variant}`, 8, { frameDurationMs: 150 }),
					x: px + TILE_SIZE / 2 - bushSize / 2,
					y: py + TILE_SIZE / 2 - bushSize / 2,
					width: bushSize,
					height: bushSize,
					sortY: py + TILE_SIZE
				});
			}

			// Trees (animated, anchored bottom-center)
			if (tile.terrain === 'tree') {
				const variant = treeVariants.get(`${col},${row}`) ?? seededVariant(col, row, seed, 4);
				const treeW = TILE_SIZE * 3;
				const treeH = variant <= 2 ? TILE_SIZE * 4 : TILE_SIZE * 3;
				decorations.push({
					animation: createAnimation(`tree${variant}`, 8, { frameDurationMs: 200 }),
					x: px + TILE_SIZE / 2 - treeW / 2,
					y: py + TILE_SIZE - treeH,
					width: treeW,
					height: treeH,
					sortY: py + TILE_SIZE,
					occludesSprites: true,
					occlusionDepthTiles: Math.max(1, Math.floor(treeH / TILE_SIZE) - 1)
				});
			}
		}
	}

	// Towers
	const towerW = TILE_SIZE * 2;
	const towerH = TILE_SIZE * 4;

	// Tower A (blue)
	const taPx = map.towerA[0] * TILE_SIZE;
	const taPy = map.towerA[1] * TILE_SIZE;
	decorations.push({
		tileId: 'blueTower:0',
		x: taPx + TILE_SIZE / 2 - towerW / 2,
		y: taPy + TILE_SIZE - towerH,
		width: towerW,
		height: towerH,
		sortY: taPy + TILE_SIZE,
		occludesSprites: true,
		occlusionDepthTiles: 3
	});

	// Tower B (red)
	const tbPx = map.towerB[0] * TILE_SIZE;
	const tbPy = map.towerB[1] * TILE_SIZE;
	decorations.push({
		tileId: 'redTower:0',
		x: tbPx + TILE_SIZE / 2 - towerW / 2,
		y: tbPy + TILE_SIZE - towerH,
		width: towerW,
		height: towerH,
		sortY: tbPy + TILE_SIZE,
		occludesSprites: true,
		occlusionDepthTiles: 3
	});

	// Sort decorations by sortY for depth ordering
	decorations.sort((a, b) => a.sortY - b.sortY);

	return { groundMap, elevationOverlay, decorations };
}
