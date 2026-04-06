import type { ClientUnit } from '$lib/types/game.js';
import type { PlacedSprite } from './types.js';
import { createAnimation } from './spriteAnimator.js';

export const TILE_SIZE = 64;

export const CLASS_TO_ATLAS: Record<string, string> = {
	warrior: 'Warrior',
	lancer: 'Lancer',
	archer: 'Archer',
	monk: 'Monk',
	scout: 'Pawn'
};

export const FRAME_SIZES: Record<string, number> = {
	Lancer: 320,
	Warrior: 192,
	Archer: 192,
	Monk: 192,
	Pawn: 192
};

export const IDLE_FRAMES: Record<string, number> = {
	Lancer: 12,
	Warrior: 8,
	Archer: 6,
	Monk: 6,
	Pawn: 8
};

export const RUN_FRAMES: Record<string, number> = {
	Lancer: 6,
	Warrior: 6,
	Archer: 4,
	Monk: 4,
	Pawn: 6
};

export const ATTACK_FRAMES: Record<string, number> = {
	Warrior: 4,
	Lancer: 3,
	Archer: 8,
	Monk: 4,
	Pawn: 4
};

export const GUARD_FRAMES: Record<string, number> = {
	Warrior: 6
};

export const HEAL_FRAMES: Record<string, number> = {
	Monk: 11
};

export function buildSpritesFromUnits(
	units: Map<string, ClientUnit>,
	activeUnitId: string | null
): PlacedSprite[] {
	const sprites: PlacedSprite[] = [];

	for (const unit of units.values()) {
		if (!unit.alive) continue;

		const atlasUnit = CLASS_TO_ATLAS[unit.unitClass] ?? 'Warrior';
		const colorPrefix = unit.team === 'A' ? 'blue' : 'red';
		const isActive = unit.id === activeUnitId;
		const animType = isActive ? 'Run' : 'Idle';
		const frameCount = isActive ? (RUN_FRAMES[atlasUnit] ?? 6) : (IDLE_FRAMES[atlasUnit] ?? 8);
		const atlasName = `${colorPrefix}${atlasUnit}${animType}`;
		const frameSize = FRAME_SIZES[atlasUnit] ?? 192;

		sprites.push({
			animation: createAnimation(atlasName, frameCount),
			x: unit.position[0] * TILE_SIZE + TILE_SIZE / 2 - frameSize / 2,
			y: unit.position[1] * TILE_SIZE + TILE_SIZE / 2 - frameSize / 2,
			width: frameSize,
			height: frameSize,
			unitId: unit.id
		});
	}

	return sprites;
}
