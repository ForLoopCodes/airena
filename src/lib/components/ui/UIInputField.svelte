<script lang="ts">
	import { loadImage } from '$lib/game/imageLoader';
	import { preparePixelCanvas, drawThreeSliceH } from './sliceRenderer';
	import { bigBarBaseDef, barImages } from './uiSprites';

	let {
		value = $bindable(''),
		placeholder = '',
		disabled = false,
		width = 300,
		scale = 2,
		name = '',
		type = 'text',
		required = false,
		minlength = undefined
	}: {
		value?: string;
		placeholder?: string;
		disabled?: boolean;
		width?: number;
		scale?: number;
		name?: string;
		type?: string;
		required?: boolean;
		minlength?: number;
	} = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let baseImg: HTMLImageElement | undefined = $state(undefined);
	let fontSize = $derived(12 * scale);

	const totalHeight = $derived(bigBarBaseDef.left.h * scale);
	const scalePadding = $derived((totalHeight - fontSize) / 2);

	function handleInput(e: Event) {
		const target = e.target as HTMLInputElement;
		value = target.value;
	}

	$effect(() => {
		loadImage(barImages.big.base).then((img) => (baseImg = img));
	});

	$effect(() => {
		if (!canvasEl || !baseImg) return;
		const ctx = preparePixelCanvas(canvasEl, width, totalHeight);
		if (!ctx) return;
		drawThreeSliceH(ctx, baseImg, bigBarBaseDef, width, scale);
	});
</script>

<div class="relative inline-block" style:width="{width}px" style:height="{totalHeight}px">
	<canvas bind:this={canvasEl} class="block" style="image-rendering: pixelated;"></canvas>
	<input
		{type}
		{name}
		{disabled}
		{placeholder}
		{required}
		{minlength}
		bind:value
		oninput={handleInput}
		class="absolute inset-0 w-full bg-transparent px-4 font-alagard text-white placeholder-white/40 focus:outline-none"
		style="height: {totalHeight}px; padding: {scalePadding}px; font-size: {fontSize}px;"
	/>
</div>
