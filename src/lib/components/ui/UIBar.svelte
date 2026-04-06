<script lang="ts">
	import type { BarSize } from './uiTypes';
	import { loadImage } from '$lib/game/imageLoader';
	import { preparePixelCanvas, drawThreeSliceH } from './sliceRenderer';
	import { bigBarBaseDef, bigBarFillRect, smallBarBaseDef, barImages } from './uiSprites';

	let {
		size = 'big',
		value = 1,
		scale = 2,
		width = 256
	}: {
		size?: BarSize;
		value?: number;
		scale?: number;
		width?: number;
	} = $props();

	let baseCanvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let fillCanvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let baseImg: HTMLImageElement | undefined = $state(undefined);
	let fillImg: HTMLImageElement | undefined = $state(undefined);

	const baseDef = $derived(size === 'big' ? bigBarBaseDef : smallBarBaseDef);
	const totalHeight = $derived(baseDef.left.h * scale);
	const clampedValue = $derived(Math.max(0, Math.min(1, value)));
	const fillWidth = $derived(Math.round(width * clampedValue));
	const fillTop = $derived(size === 'big' ? 'top-5.5' : 'top-3');
	const capWidth = $derived(size === 'big' ? 35 : 26);
	const leftInset = $derived(size === 'big' ? "left-4.5" : "left-3.5");
	const borderWidth = $derived(size === 'big' ? "border-3" : "border-2");
	const roundedSize = $derived(size === 'big' ? 'rounded-lg' : 'rounded-sm');
	const scaleStyle = $derived(size === 'big' ? 'scale-y-115' : 'scale-y-105');

	$effect(() => {
		const urls = barImages[size];
		loadImage(urls.base).then((img) => (baseImg = img));
		loadImage(urls.fill).then((img) => (fillImg = img));
	});

	$effect(() => {
		if (!baseCanvasEl || !baseImg) return;
		const ctx = preparePixelCanvas(baseCanvasEl, width, totalHeight);
		if (!ctx) return;
		drawThreeSliceH(ctx, baseImg, baseDef, width, scale);
	});

	$effect(() => {
		if (!fillCanvasEl || !fillImg || fillWidth <= 0) return;
		const ctx = preparePixelCanvas(fillCanvasEl, fillWidth, totalHeight);
		if (!ctx) return;
		drawThreeSliceH(
			ctx,
			fillImg,
			{
				left: { ...bigBarFillRect },
				center: { ...bigBarFillRect, x: 0 },
				right: { ...bigBarFillRect }
			},
			fillWidth,
			scale
		);
	});
</script>

<div class="relative inline-block" style:width="{width}px" style:height="{totalHeight}px">
	<canvas
		bind:this={baseCanvasEl}
		class="absolute top-0 left-0 block"
		style="image-rendering: pixelated;"
	></canvas>
	<div
		class="absolute overflow-hidden {scaleStyle} {fillTop} {leftInset} block scale-y-95 {roundedSize} border-[#161C2E] {borderWidth}"
		style:width="{fillWidth - capWidth}px"
		style:height="{totalHeight / 2 - 4}px"
		style:max-width="{width - 16}px"
		style="image-rendering: pixelated;"
	>
		{#if fillWidth > 0}
			<canvas
				bind:this={fillCanvasEl}
				style:width="{fillWidth - capWidth}px"
				style:height="{totalHeight}px"
				style:max-width="{width - 16}px"
				style="image-rendering: pixelated;"
			></canvas>
		{/if}
	</div>
</div>
