import type { PlacedSprite } from './types.js';
import type { MatchState, QueuedAnimation } from './matchState.svelte.js';
import type { GameAnimation } from '$lib/types/animation.js';
import type { Position } from '$lib/types/game.js';
import { createAnimation } from './spriteAnimator.js';
import {
	CLASS_TO_ATLAS,
	FRAME_SIZES,
	IDLE_FRAMES,
	RUN_FRAMES,
	ATTACK_FRAMES,
	GUARD_FRAMES,
	HEAL_FRAMES,
	TILE_SIZE
} from './unitSpriteBuilder.js';

type ActiveAnimation = {
	queued: QueuedAnimation;
	elapsed: number;
	duration: number;
	/** Snapshot of sprite positions at animation start */
	startPositions: Map<string, { x: number; y: number }>;
};

export function createAnimationController(matchState: MatchState) {
	let sprites = $state.raw<PlacedSprite[]>([]);
	let spriteMap = new Map<string, PlacedSprite>();
	let active: ActiveAnimation | null = null;
	let focusUnitId: string | null = null;

	function getUnitAtlasName(unitId: string): string {
		const unit = matchState.units.get(unitId);
		if (!unit) return 'Warrior';
		return CLASS_TO_ATLAS[unit.unitClass] ?? 'Warrior';
	}

	function getUnitColorPrefix(unitId: string): string {
		const unit = matchState.units.get(unitId);
		if (!unit) return 'blue';
		return unit.team === 'A' ? 'blue' : 'red';
	}

	function tileToPixel(pos: Position, frameSize: number): { x: number; y: number } {
		return {
			x: pos[0] * TILE_SIZE + TILE_SIZE / 2 - frameSize / 2,
			y: pos[1] * TILE_SIZE + TILE_SIZE / 2 - frameSize / 2
		};
	}

	function rebuildSprites(): void {
		const newSprites: PlacedSprite[] = [];
		const newMap = new Map<string, PlacedSprite>();

		for (const unit of matchState.units.values()) {
			if (!unit.alive) continue;

			const atlasUnit = CLASS_TO_ATLAS[unit.unitClass] ?? 'Warrior';
			const colorPrefix = unit.team === 'A' ? 'blue' : 'red';
			const frameCount = IDLE_FRAMES[atlasUnit] ?? 8;
			const atlasName = `${colorPrefix}${atlasUnit}Idle`;
			const frameSize = FRAME_SIZES[atlasUnit] ?? 192;

			const sprite: PlacedSprite = {
				animation: createAnimation(atlasName, frameCount),
				x: unit.position[0] * TILE_SIZE + TILE_SIZE / 2 - frameSize / 2,
				y: unit.position[1] * TILE_SIZE + TILE_SIZE / 2 - frameSize / 2,
				width: frameSize,
				height: frameSize,
				unitId: unit.id,
				opacity: 1
			};

			newSprites.push(sprite);
			newMap.set(unit.id, sprite);
		}

		sprites = newSprites;
		spriteMap = newMap;
	}

	function switchSpriteAnimation(
		sprite: PlacedSprite,
		animSuffix: string,
		frameCount: number,
		loop: boolean
	): void {
		const unitId = sprite.unitId;
		if (!unitId) return;
		const color = getUnitColorPrefix(unitId);
		const atlas = getUnitAtlasName(unitId);
		const atlasName = `${color}${atlas}${animSuffix}`;

		// Only switch if not already playing this animation
		if (sprite.animation.atlasName !== atlasName) {
			sprite.animation = createAnimation(atlasName, frameCount, { loop });
		}
	}

	function startAnimation(queued: QueuedAnimation): void {
		const anim = queued.animation;
		const startPositions = new Map<string, { x: number; y: number }>();

		// Snapshot current sprite positions
		for (const [id, sprite] of spriteMap) {
			startPositions.set(id, { x: sprite.x, y: sprite.y });
		}

		const duration = anim.durationMs / matchState.playbackSpeed;

		active = { queued, elapsed: 0, duration, startPositions };

		// Track which unit the camera should follow
		if (anim.kind === 'move') focusUnitId = anim.unitId;
		else if (anim.kind === 'attack') focusUnitId = anim.attackerId;
		else if (anim.kind === 'ability') focusUnitId = anim.unitId;
		else if (anim.kind === 'death') focusUnitId = anim.unitId;
		else focusUnitId = null;

		// Set up sprite animation sheets for the active animation
		setupAnimationSheets(anim);
	}

	function setupAnimationSheets(anim: GameAnimation): void {
		switch (anim.kind) {
			case 'move': {
				const sprite = spriteMap.get(anim.unitId);
				if (sprite) {
					const atlas = getUnitAtlasName(anim.unitId);
					const frames = RUN_FRAMES[atlas] ?? 6;
					switchSpriteAnimation(sprite, 'Run', frames, true);
				}
				break;
			}
			case 'attack': {
				const sprite = spriteMap.get(anim.attackerId);
				if (sprite) {
					const atlas = getUnitAtlasName(anim.attackerId);
					const frames = ATTACK_FRAMES[atlas] ?? 4;
					switchSpriteAnimation(sprite, 'Attack', frames, false);
				}
				break;
			}
			case 'death':
				// Keep current (Idle) animation, just fade opacity
				break;
			case 'ability': {
				const sprite = spriteMap.get(anim.unitId);
				if (!sprite) break;
				const atlas = getUnitAtlasName(anim.unitId);

				switch (anim.abilityType) {
					case 'defend': {
						const frames = GUARD_FRAMES[atlas];
						if (frames) {
							switchSpriteAnimation(sprite, 'Guard', frames, false);
						}
						break;
					}
					case 'pierce': {
						const frames = ATTACK_FRAMES[atlas] ?? 3;
						switchSpriteAnimation(sprite, 'Attack', frames, false);
						break;
					}
					case 'rain': {
						const frames = ATTACK_FRAMES[atlas] ?? 8;
						switchSpriteAnimation(sprite, 'Attack', frames, false);
						break;
					}
					case 'heal': {
						const frames = HEAL_FRAMES[atlas];
						if (frames) {
							switchSpriteAnimation(sprite, 'Heal', frames, false);
						}
						break;
					}
					case 'reveal':
						// Keep Idle, will pulse opacity
						break;
				}
				break;
			}
		}
	}

	function interpolate(anim: GameAnimation, progress: number): void {
		switch (anim.kind) {
			case 'move':
				interpolateMove(anim.unitId, anim.path, progress);
				break;
			case 'attack':
				interpolateAttack(anim.attackerId, anim.targetId, progress);
				break;
			case 'death':
				interpolateDeath(anim.unitId, progress);
				break;
			case 'ability':
				interpolateAbility(anim, progress);
				break;
			// wait, roundTransition, towerDamage: no visual interpolation
		}
	}

	function interpolateMove(unitId: string, path: readonly Position[], progress: number): void {
		const sprite = spriteMap.get(unitId);
		if (!sprite || !active) return;

		const startPos = active.startPositions.get(unitId);
		if (!startPos) return;

		const frameSize = sprite.width;

		// Build full waypoint list: start position + path positions (in pixels)
		const waypoints: { x: number; y: number }[] = [{ x: startPos.x, y: startPos.y }];
		for (const pos of path) {
			const px = tileToPixel(pos, frameSize);
			waypoints.push(px);
		}

		if (waypoints.length < 2) return;

		// Distribute time evenly across segments
		const segmentCount = waypoints.length - 1;
		const segProgress = progress * segmentCount;
		const segIndex = Math.min(Math.floor(segProgress), segmentCount - 1);
		const segT = segProgress - segIndex;

		const from = waypoints[segIndex];
		const to = waypoints[segIndex + 1];

		sprite.x = from.x + (to.x - from.x) * segT;
		sprite.y = from.y + (to.y - from.y) * segT;
	}

	function interpolateAttack(attackerId: string, targetId: string, progress: number): void {
		const sprite = spriteMap.get(attackerId);
		if (!sprite || !active) return;

		const startPos = active.startPositions.get(attackerId);
		if (!startPos) return;

		// Find target position
		let targetX: number;
		let targetY: number;

		if (targetId.startsWith('tower_')) {
			const tower = targetId === 'tower_A' ? matchState.towerA : matchState.towerB;
			const frameSize = sprite.width;
			const px = tileToPixel(tower.position, frameSize);
			targetX = px.x;
			targetY = px.y;
		} else {
			const targetSprite = spriteMap.get(targetId);
			if (targetSprite) {
				targetX = targetSprite.x;
				targetY = targetSprite.y;
			} else {
				// Target might be dead, use unit data
				const targetUnit = matchState.units.get(targetId);
				if (!targetUnit) return;
				const frameSize = sprite.width;
				const px = tileToPixel(targetUnit.position, frameSize);
				targetX = px.x;
				targetY = px.y;
			}
		}

		// Compute direction vector
		const dx = targetX - startPos.x;
		const dy = targetY - startPos.y;
		const dist = Math.sqrt(dx * dx + dy * dy);
		if (dist === 0) return;

		const nx = dx / dist;
		const ny = dy / dist;
		const lungeDistance = 12;

		// First half: lunge toward target; second half: return
		let offsetX: number;
		let offsetY: number;

		if (progress < 0.5) {
			const t = progress / 0.5;
			offsetX = nx * lungeDistance * t;
			offsetY = ny * lungeDistance * t;
		} else {
			const t = (progress - 0.5) / 0.5;
			offsetX = nx * lungeDistance * (1 - t);
			offsetY = ny * lungeDistance * (1 - t);
		}

		sprite.x = startPos.x + offsetX;
		sprite.y = startPos.y + offsetY;
	}

	function interpolateDeath(unitId: string, progress: number): void {
		const sprite = spriteMap.get(unitId);
		if (!sprite) return;

		sprite.opacity = 1 - progress;
	}

	function interpolateAbility(
		anim: GameAnimation & { kind: 'ability' },
		progress: number
	): void {
		switch (anim.abilityType) {
			case 'pierce': {
				if (anim.data.type !== 'pierce') break;
				interpolateMove(anim.unitId, anim.data.path, progress);
				break;
			}
			case 'reveal': {
				// Opacity pulse: 1→0.5→1
				const sprite = spriteMap.get(anim.unitId);
				if (!sprite) break;
				if (progress < 0.5) {
					sprite.opacity = 1 - 0.5 * (progress / 0.5);
				} else {
					sprite.opacity = 0.5 + 0.5 * ((progress - 0.5) / 0.5);
				}
				break;
			}
			// defend, rain, heal: animation sheet plays in place (no position changes)
		}
	}

	function completeAnimation(): void {
		if (!active) return;

		const queued = active.queued;
		active = null;
		focusUnitId = null;

		// Complete in matchState (applies deferred state updates)
		matchState.completeCurrentAnimation(queued);

		// Rebuild sprites to sync with updated matchState
		rebuildSprites();
	}

	function tick(deltaMs: number): void {
		// If no active animation, try to pop the next one
		if (!active) {
			const next = matchState.popNextAnimation();
			if (next) {
				// Ensure sprites are built before starting
				if (sprites.length === 0) {
					rebuildSprites();
				}
				startAnimation(next);
			} else {
				// No animations — sync sprites if units changed
				syncIfNeeded();
				return;
			}
		}

		if (!active) return;

		// Advance elapsed time
		active.elapsed += deltaMs;
		const progress = Math.min(active.elapsed / active.duration, 1);

		// Interpolate
		interpolate(active.queued.animation, progress);

		// Check completion
		if (progress >= 1) {
			completeAnimation();
		}
	}

	function syncIfNeeded(): void {
		// Rebuild sprites when units change and no animation is playing
		const unitCount = [...matchState.units.values()].filter((u) => u.alive).length;
		if (unitCount !== sprites.length || sprites.length === 0) {
			if (matchState.units.size > 0) {
				rebuildSprites();
			}
		}
	}

	return {
		get sprites() {
			return sprites;
		},
		get focusPosition(): { x: number; y: number } | null {
			if (!focusUnitId) return null;
			const sprite = spriteMap.get(focusUnitId);
			if (!sprite) return null;
			return { x: sprite.x + sprite.width / 2, y: sprite.y + sprite.height / 2 };
		},
		tick,
		rebuildSprites
	};
}

export type AnimationController = ReturnType<typeof createAnimationController>;
