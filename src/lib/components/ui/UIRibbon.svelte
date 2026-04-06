<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { RibbonColor } from './uiTypes';
	import ThreeSliceStrip from './ThreeSliceStrip.svelte';
	import {
		bigRibbonDefs,
		smallRibbonDefs,
		bigRibbonsImage,
		smallRibbonsImage,
		bigRibbonInsets,
		bigRibbonContentInsets,
		smallRibbonRegularInsets,
		smallRibbonSmallInsets,
		smallRibbonContentInsets
	} from './uiSprites';

	let {
		size = 'big',
		color = 'teal',
		variant = 'regular',
		scale = 2,
		width,
		minWidth,
		class: className = '',
		style = '',
		children
	}: {
		size?: 'big' | 'small';
		color?: RibbonColor;
		variant?: 'regular' | 'small';
		scale?: number;
		width?: number;
		minWidth?: number;
		class?: string;
		style?: string;
		children?: Snippet;
	} = $props();

	const def = $derived(size === 'big' ? bigRibbonDefs[color] : smallRibbonDefs[color][variant]);
	const imageSrc = $derived(size === 'big' ? bigRibbonsImage : smallRibbonsImage);
	const resolvedMinWidth = $derived(
		Math.max(Math.floor(minWidth ?? 0), 500, (def.left.w + def.right.w) * scale)
	);
	const insets = $derived(
		size === 'big'
			? bigRibbonInsets
			: variant === 'regular'
				? smallRibbonRegularInsets
				: smallRibbonSmallInsets
	);
	const contentInsets = $derived(
		size === 'big' ? bigRibbonContentInsets : smallRibbonContentInsets
	);
</script>

<ThreeSliceStrip
	{imageSrc}
	{def}
	{scale}
	{width}
	fallbackWidth={size === 'big' ? 550 : 430}
	minWidth={resolvedMinWidth}
	{insets}
	{contentInsets}
	class={className}
	{style}
>
	{#if children}
		{@render children()}
	{/if}
</ThreeSliceStrip>
