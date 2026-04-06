import type { SpriteAnimation, LoadedAtlas, Camera, DecorationSprite } from './types';
import { resolveRegion } from './atlas';

export function drawSprite(
	ctx: CanvasRenderingContext2D,
	atlases: Map<string, LoadedAtlas>,
	animation: SpriteAnimation,
	x: number,
	y: number,
	width: number,
	height: number,
	camera: Camera,
	opacity: number = 1
): void {
	const tileId = `${animation.atlasName}:${animation.currentFrame}`;
	const resolved = resolveRegion(tileId);
	if (!resolved) return;

	const atlas = atlases.get(resolved.atlasName);
	if (!atlas) return;

	const destX = x - camera.x;
	const destY = y - camera.y;

	if (destX + width < 0 || destY + height < 0) return;
	if (destX > ctx.canvas.width || destY > ctx.canvas.height) return;

	if (opacity < 1) {
		ctx.globalAlpha = opacity;
	}

	ctx.drawImage(
		atlas.image,
		resolved.region.x,
		resolved.region.y,
		resolved.region.width,
		resolved.region.height,
		destX,
		destY,
		width,
		height
	);

	if (opacity < 1) {
		ctx.globalAlpha = 1;
	}
}

export function drawDecoration(
	ctx: CanvasRenderingContext2D,
	atlases: Map<string, LoadedAtlas>,
	sprite: DecorationSprite,
	camera: Camera
): void {
	let tileId: string;

	if (sprite.tileId) {
		tileId = sprite.tileId;
	} else if (sprite.animation) {
		tileId = `${sprite.animation.atlasName}:${sprite.animation.currentFrame}`;
	} else {
		return;
	}

	const resolved = resolveRegion(tileId);
	if (!resolved) return;

	const atlas = atlases.get(resolved.atlasName);
	if (!atlas) return;

	const destX = sprite.x - camera.x;
	const destY = sprite.y - camera.y;

	if (destX + sprite.width < 0 || destY + sprite.height < 0) return;
	if (destX > ctx.canvas.width || destY > ctx.canvas.height) return;

	ctx.drawImage(
		atlas.image,
		resolved.region.x,
		resolved.region.y,
		resolved.region.width,
		resolved.region.height,
		destX,
		destY,
		sprite.width,
		sprite.height
	);
}
