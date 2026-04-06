<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ThreeSliceHDef, Insets } from './uiTypes';
	import { loadImage } from '$lib/game/imageLoader';
	import { preparePixelCanvas, drawThreeSliceH } from './sliceRenderer';

	let {
		imageSrc,
		def,
		scale = 2,
		width,
		fallbackWidth = 400,
		minWidth = 0,
		insets,
		contentInsets,
		class: className = '',
		style = '',
		children
	}: {
		imageSrc: string;
		def: ThreeSliceHDef;
		scale?: number;
		width?: number;
		fallbackWidth?: number;
		minWidth?: number;
		insets?: Insets;
		contentInsets?: Insets;
		class?: string;
		style?: string;
		children?: Snippet;
	} = $props();

	function clamp(value: number, min: number): number {
		return Math.max(min, value);
	}

	let hostEl: HTMLDivElement | undefined = $state(undefined);
	let canvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let img: HTMLImageElement | undefined = $state(undefined);
	let measuredWidth = $state(0);

	const totalHeight = $derived(def.left.h * scale);
	const contentLeft = $derived(def.left.w * scale);
	const contentRight = $derived(def.right.w * scale);
	const resolvedWidth = $derived(
		clamp(width ?? (measuredWidth > 0 ? measuredWidth : fallbackWidth), Math.floor(minWidth))
	);

	const hitTop = $derived((insets?.top ?? 0) * scale);
	const hitBottom = $derived((insets?.bottom ?? 0) * scale);
	const hitLeft = $derived((insets?.left ?? 0) * scale);
	const hitRight = $derived((insets?.right ?? 0) * scale);
	const hitHeight = $derived(totalHeight - hitTop - hitBottom);

	const innerTop = $derived((contentInsets?.top ?? 0) * scale);
	const innerBottom = $derived((contentInsets?.bottom ?? 0) * scale);

	$effect(() => {
		if (!hostEl || width !== undefined) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			measuredWidth = Math.round(entry.contentRect.width);
		});
		observer.observe(hostEl);
		return () => observer.disconnect();
	});

	$effect(() => {
		loadImage(imageSrc).then((loaded) => {
			img = loaded;
		});
	});

	$effect(() => {
		if (!canvasEl || !img) return;
		const ctx = preparePixelCanvas(canvasEl, resolvedWidth, totalHeight);
		if (!ctx) return;
		drawThreeSliceH(ctx, img, def, resolvedWidth, scale);
	});
</script>

<div
	bind:this={hostEl}
	class={`relative inline-block ${className}`.trim()}
	{style}
	style:width={width !== undefined ? `${resolvedWidth}px` : undefined}
	style:height={`${totalHeight}px`}
>
	<canvas
		bind:this={canvasEl}
		class="pointer-events-none absolute inset-0 block"
		style="image-rendering: pixelated;"
	></canvas>
	<div
		class="absolute flex items-center justify-center"
		style:left="{contentLeft}px"
		style:top="{innerTop}px"
		style:width="{resolvedWidth - contentLeft - contentRight}px"
		style:height="{totalHeight - innerTop - innerBottom}px"
	>
		{#if children}
			{@render children()}
		{/if}
	</div>
</div>
