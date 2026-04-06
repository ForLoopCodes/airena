<script lang="ts">
	import { loadImage } from '$lib/game/imageLoader';
	import { preparePixelCanvas, drawThreeSliceH } from './sliceRenderer';
	import { bigBarBaseDef, barImages } from './uiSprites';

	let {
		value = $bindable(''),
		options = [],
		disabled = false,
		width = 300,
		scale = 2
	}: {
		value?: string;
		options?: { label: string; value: string }[];
		disabled?: boolean;
		width?: number;
		scale?: number;
	} = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let baseImg: HTMLImageElement | undefined = $state(undefined);
	let fontSize = $derived(12 * scale);

	const totalHeight = $derived(bigBarBaseDef.left.h * scale);
	// Center the text vertically within the canvas height
	const scalePadding = $derived((totalHeight - fontSize) / 2);

	function handleChange(e: Event) {
		const target = e.target as HTMLSelectElement;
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
	<select
		{disabled}
		bind:value
		onchange={handleChange}
		class="absolute inset-0 w-full cursor-pointer bg-transparent px-4 font-alagard text-white focus:outline-none"
		style="height: {totalHeight}px; padding-left: {scalePadding}px; padding-right: {scalePadding}px; appearance: none; font-size: {fontSize}px;"
	>
		{#each options as option}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
</div>

<style>
	select option {
		color: white;
		background: #5a4643;
	}
</style>
