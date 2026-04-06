<script lang="ts">
	import type { Snippet } from 'svelte';
	import NineSlicePanel from './NineSlicePanel.svelte';
	import { bannerDef, bannerImage, bannerInsets } from './uiSprites';

	let {
		scale = 2,
		width,
		height,
		minWidth,
		minHeight,
		flipped = false,
		class: className = '',
		style = '',
		children
	}: {
		scale?: number;
		width?: number;
		height?: number;
		minWidth?: number;
		minHeight?: number;
		flipped?: boolean;
		class?: string;
		style?: string;
		children?: Snippet;
	} = $props();

	function hasWidthUtility(classes: string): boolean {
		return /(^|\s)(?:[a-z0-9-]+:)*w-/.test(classes);
	}

	function hasHeightUtility(classes: string): boolean {
		return /(^|\s)(?:[a-z0-9-]+:)*h-/.test(classes);
	}

	const usesResponsiveWidth = $derived(width === undefined && hasWidthUtility(className));
	const usesResponsiveHeight = $derived(height === undefined && hasHeightUtility(className));

	const bannerMinWidth = $derived(Math.max(0, Math.floor(minWidth ?? 0)));
	const bannerMinHeight = $derived(Math.max(0, Math.floor(minHeight ?? 0)));
	const resolvedWidth = $derived(usesResponsiveWidth ? undefined : (width ?? 480));
	const resolvedHeight = $derived(usesResponsiveHeight ? undefined : (height ?? 400));
	const panelClass = $derived(
		`${usesResponsiveWidth ? 'w-full' : ''} ${usesResponsiveHeight ? 'h-full' : ''}`.trim()
	);
</script>

<div
	class={`relative inline-block ${className}`.trim()}
	{style}
	style:transform={flipped ? 'scaleX(-1)' : 'none'}
>
	<NineSlicePanel
		imageSrc={bannerImage}
		def={bannerDef}
		{scale}
		width={resolvedWidth}
		height={resolvedHeight}
		fallbackWidth={480}
		fallbackHeight={400}
		minWidth={bannerMinWidth}
		minHeight={bannerMinHeight}
		insets={bannerInsets}
		class={panelClass}
	>
		<div style:transform={flipped ? 'scaleX(-1)' : 'none'} class="h-full w-full">
			{#if children}
				{@render children()}
			{/if}
		</div>
	</NineSlicePanel>
</div>
