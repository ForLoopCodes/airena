<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { NineSliceDef, Insets } from './uiTypes';
	import { loadImage } from '$lib/game/imageLoader';
	import { preparePixelCanvas, drawNineSlice } from './sliceRenderer';

	let {
		imageSrc,
		def,
		scale = 2,
		width,
		height,
		fallbackWidth = 256,
		fallbackHeight = 192,
		minWidth = 0,
		minHeight = 0,
		insets,
		scrollable = true,
		class: className = '',
		style = '',
		children
	}: {
		imageSrc: string;
		def: NineSliceDef;
		scale?: number;
		width?: number;
		height?: number;
		fallbackWidth?: number;
		fallbackHeight?: number;
		minWidth?: number;
		minHeight?: number;
		insets?: Insets;
		scrollable?: boolean;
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
	let measuredHeight = $state(0);

	const resolvedWidth = $derived(
		clamp(width ?? (measuredWidth > 0 ? measuredWidth : fallbackWidth), Math.floor(minWidth))
	);
	const resolvedHeight = $derived(
		clamp(height ?? (measuredHeight > 0 ? measuredHeight : fallbackHeight), Math.floor(minHeight))
	);

	const contentLeft = $derived(def.tl.w * scale);
	const contentTop = $derived(def.tl.h * scale);
	const contentRight = $derived(def.tr.w * scale);
	const contentBottom = $derived(def.bl.h * scale);

	const hitTop = $derived((insets?.top ?? 0) * scale);
	const hitBottom = $derived((insets?.bottom ?? 0) * scale);
	const hitLeft = $derived((insets?.left ?? 0) * scale);
	const hitRight = $derived((insets?.right ?? 0) * scale);
	const hitWidth = $derived(resolvedWidth - hitLeft - hitRight);
	const hitHeight = $derived(resolvedHeight - hitTop - hitBottom);

	$effect(() => {
		if (!hostEl || (width !== undefined && height !== undefined)) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			if (width === undefined) measuredWidth = Math.round(entry.contentRect.width);
			if (height === undefined) measuredHeight = Math.round(entry.contentRect.height);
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
		const ctx = preparePixelCanvas(canvasEl, resolvedWidth, resolvedHeight);
		if (!ctx) return;
		drawNineSlice(ctx, img, def, resolvedWidth, resolvedHeight, scale);
	});
</script>

<div
	bind:this={hostEl}
	class={`relative inline-block ${className}`.trim()}
	{style}
	style:width={width !== undefined ? `${resolvedWidth}px` : undefined}
	style:height={height !== undefined ? `${resolvedHeight}px` : undefined}
>
	<canvas
		bind:this={canvasEl}
		class="pointer-events-none absolute inset-0 block"
		style="image-rendering: pixelated;"
	></canvas>
	<div
		class="absolute overflow-hidden"
		style:left="{hitLeft}px"
		style:top="{hitTop + 20}px"
		style:width="{hitWidth}px"
		style:height="{hitHeight}px"
	>
		<div
			class="h-full w-full"
			class:flex={!scrollable}
			class:items-center={!scrollable}
			class:justify-center={!scrollable}
			class:overflow-hidden={!scrollable}
			class:flex-col={scrollable}
			class:overflow-y-auto={scrollable}
			class:hidden-scrollbar={scrollable}
			style:padding-left="{0 - hitLeft}px"
			style:padding-top="{0 - hitTop}px"
			style:padding-right="{0 - hitRight}px"
			style:padding-bottom="{0 - hitBottom}px"
		>
			{#if children}
				{@render children()}
			{/if}
		</div>
	</div>
</div>

<style>
	/* Hide scrollbar but allow scrolling */
	.hidden-scrollbar::-webkit-scrollbar {
		border-radius: 8px;
	}
	.hidden-scrollbar::-webkit-scrollbar-thumb {
		background: #9b8047;
		border-radius: 8px;
	}
	.hidden-scrollbar::-webkit-scrollbar-thumb:hover {
		background: #ccb88d;
	}
	.hidden-scrollbar::-webkit-scrollbar-track {
		background: #ccb88d33;
	}
	.hidden-scrollbar {
		scrollbar-width: thin;
		scrollbar-color: #ccb88d transparent;
	}
</style>
