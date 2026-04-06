<script lang="ts">
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from './TileMapCanvas.svelte';
	import { generateGrassMap } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import type { PlacedSprite, SceneRenderData } from '$lib/game/types';

	let { class: className = '' }: { class?: string } = $props();

	const grassMap = generateGrassMap(32, 32);

	const scene: SceneRenderData = {
		groundMap: grassMap,
		elevationOverlay: { width: 32, height: 32, tiles: [] },
		decorations: []
	};

	function centeredSprite(
		atlasName: string,
		frameCount: number,
		frameSize: number,
		tileCol: number,
		tileRow: number
	): PlacedSprite {
		const tileCenterX = tileCol * 64 + 32;
		const tileCenterY = tileRow * 64 + 32;
		return {
			animation: createAnimation(atlasName, frameCount),
			x: tileCenterX - frameSize / 2,
			y: tileCenterY - frameSize / 2,
			width: frameSize,
			height: frameSize
		};
	}

	const demoSprites: PlacedSprite[] = [
		centeredSprite('redWarriorIdle', 8, 192, 1, 1),
		centeredSprite('blueArcherAttack', 8, 192, 1, 2),
		centeredSprite('redMonkRun', 4, 192, 1, 3)
	];
</script>

<div class="pointer-events-none fixed inset-0 -z-10 {className}">
	<TileMapCanvas {scene} sprites={demoSprites} autoPan />
	<div class="absolute inset-0 bg-black/60"></div>
</div>
