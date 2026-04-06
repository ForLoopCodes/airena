<script lang="ts">
	import { loadImage } from '$lib/game/imageLoader';
	import { preparePixelCanvas, drawThreeSliceH } from './sliceRenderer';
	import { bigBarFillRect, barImages } from './uiSprites';

	let {
		size = 'big',
		width = 300
	}: {
		size?: 'big' | 'small';
		value?: number;
		width?: number;
	} = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let fillImg: HTMLImageElement | undefined = $state(undefined);

	const fillRect = bigBarFillRect;
	const canvasHeight = $derived(size === 'big' ? 51 : 19);
	const scale = 2;

	$effect(() => {
		loadImage(barImages[size].fill).then((img) => (fillImg = img));
	});

	$effect(() => {
		if (!canvasEl || !fillImg) return;
		const ctx = preparePixelCanvas(canvasEl, width, canvasHeight);
		if (!ctx) return;

		drawThreeSliceH(
			ctx,
			fillImg,
			{
				left: { ...fillRect },
				center: { ...fillRect, x: 0 },
				right: { ...fillRect }
			},
			width,
			scale
		);
	});
</script>

<canvas bind:this={canvasEl} class="block" style="image-rendering: pixelated;"></canvas>
