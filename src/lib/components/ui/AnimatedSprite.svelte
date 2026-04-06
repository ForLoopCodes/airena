<script lang="ts">
	import { getAtlasConfig } from '$lib/game/atlas';
	import { loadImage } from '$lib/game/imageLoader';
	import { createAnimation, updateAnimation } from '$lib/game/spriteAnimator';
	import type { SpriteAnimation, SpriteStripConfig } from '$lib/game/types';

	let {
		atlasName,
		frameCount,
		size = 48
	}: {
		atlasName: string;
		frameCount: number;
		size?: number;
	} = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let img: HTMLImageElement | undefined = $state(undefined);
	let stripConfig: SpriteStripConfig | undefined = $state(undefined);
	let anim: SpriteAnimation = $derived.by(() => createAnimation(atlasName, frameCount));

	$effect(() => {
		const config = getAtlasConfig(atlasName);
		if (!config || config.kind !== 'sprite-strip') return;
		stripConfig = config;
		loadImage(config.imagePath).then((loaded) => {
			img = loaded;
		});
	});

	$effect(() => {
		if (!canvasEl || !img || !stripConfig) return;
		const fw = stripConfig.frameWidth;
		const fh = stripConfig.frameHeight;

		const ctx = canvasEl.getContext('2d');
		if (!ctx) return;

		let localAnim = anim;
		let lastTimestamp = 0;
		let frameId = 0;

		function loop(timestamp: number) {
			const deltaMs = lastTimestamp === 0 ? 0 : timestamp - lastTimestamp;
			lastTimestamp = timestamp;

			localAnim = updateAnimation(localAnim, deltaMs);

			ctx!.imageSmoothingEnabled = false;
			ctx!.clearRect(0, 0, size, size);

			const sx = localAnim.currentFrame * fw;
			ctx!.drawImage(img!, sx, 0, fw, fh, 0, 0, size, size);

			frameId = requestAnimationFrame(loop);
		}

		frameId = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(frameId);
	});
</script>

<canvas
	bind:this={canvasEl}
	width={size}
	height={size}
	class="block"
	style="image-rendering: pixelated;"
></canvas>
