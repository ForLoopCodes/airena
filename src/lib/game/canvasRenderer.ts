import type { TileMapData, RenderConfig, LoadedAtlas, AtlasRegion, Camera } from './types';
import { resolveRegion } from './atlas';

export function clearCanvas(ctx: CanvasRenderingContext2D, config: RenderConfig): void {
	ctx.clearRect(0, 0, config.canvasWidth, config.canvasHeight);
}

function drawTile(
	ctx: CanvasRenderingContext2D,
	image: HTMLImageElement,
	source: AtlasRegion,
	destX: number,
	destY: number,
	destWidth: number,
	destHeight: number
): void {
	ctx.drawImage(
		image,
		source.x,
		source.y,
		source.width,
		source.height,
		destX,
		destY,
		destWidth,
		destHeight
	);
}

export function renderTileMap(
	ctx: CanvasRenderingContext2D,
	map: TileMapData,
	atlases: Map<string, LoadedAtlas>,
	config: RenderConfig,
	camera: Camera
): void {
	const tileSize = config.tileDisplaySize;

	const startCol = Math.max(0, Math.floor(camera.x / tileSize));
	const startRow = Math.max(0, Math.floor(camera.y / tileSize));
	const endCol = Math.min(map.width, Math.ceil((camera.x + config.canvasWidth) / tileSize));
	const endRow = Math.min(map.height, Math.ceil((camera.y + config.canvasHeight) / tileSize));

	for (let row = startRow; row < endRow; row++) {
		for (let col = startCol; col < endCol; col++) {
			const tileId = map.tiles[row][col];
			const resolved = resolveRegion(tileId);
			if (!resolved) continue;

			const atlas = atlases.get(resolved.atlasName);
			if (!atlas) continue;

			drawTile(
				ctx,
				atlas.image,
				resolved.region,
				col * tileSize - camera.x,
				row * tileSize - camera.y,
				tileSize,
				tileSize
			);
		}
	}
}
