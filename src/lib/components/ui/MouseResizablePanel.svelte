<script lang="ts">
	import type { Snippet } from 'svelte';

	type ResizeAxis = 'both' | 'x' | 'y';

	type DragState = {
		pointerId: number;
		startX: number;
		startY: number;
		startWidth: number;
		startHeight: number;
	};

	let {
		title = 'Resizable Preview',
		initialWidth = 540,
		initialHeight = 300,
		minWidth = 260,
		minHeight = 160,
		maxWidth = 1400,
		maxHeight = 900,
		resizeAxis = 'both',
		children
	}: {
		title?: string;
		initialWidth?: number;
		initialHeight?: number;
		minWidth?: number;
		minHeight?: number;
		maxWidth?: number;
		maxHeight?: number;
		resizeAxis?: ResizeAxis;
		children?: Snippet<[number, number]>;
	} = $props();

	function clamp(value: number, min: number, max: number): number {
		return Math.max(min, Math.min(max, value));
	}

	let initialized = $state(false);
	let width = $state(540);
	let height = $state(300);
	let dragState = $state<DragState | null>(null);

	const resizing = $derived(dragState !== null);
	const cursorClass = $derived(
		resizeAxis === 'x'
			? 'cursor-ew-resize'
			: resizeAxis === 'y'
				? 'cursor-ns-resize'
				: 'cursor-se-resize'
	);

	$effect(() => {
		if (!initialized) {
			width = clamp(initialWidth, minWidth, maxWidth);
			height = clamp(initialHeight, minHeight, maxHeight);
			initialized = true;
			return;
		}

		if (dragState) return;
		const clampedWidth = clamp(width, minWidth, maxWidth);
		const clampedHeight = clamp(height, minHeight, maxHeight);
		if (clampedWidth !== width) width = clampedWidth;
		if (clampedHeight !== height) height = clampedHeight;
	});

	function startResize(event: PointerEvent): void {
		event.preventDefault();
		event.stopPropagation();
		dragState = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			startWidth: width,
			startHeight: height
		};
	}

	$effect(() => {
		if (!dragState) return;

		const onPointerMove = (event: PointerEvent): void => {
			if (!dragState || event.pointerId !== dragState.pointerId) return;

			if (resizeAxis !== 'y') {
				width = clamp(
					dragState.startWidth + (event.clientX - dragState.startX),
					minWidth,
					maxWidth
				);
			}

			if (resizeAxis !== 'x') {
				height = clamp(
					dragState.startHeight + (event.clientY - dragState.startY),
					minHeight,
					maxHeight
				);
			}
		};

		const stopResize = (event: PointerEvent): void => {
			if (!dragState || event.pointerId !== dragState.pointerId) return;
			dragState = null;
		};

		window.addEventListener('pointermove', onPointerMove);
		window.addEventListener('pointerup', stopResize);
		window.addEventListener('pointercancel', stopResize);

		return () => {
			window.removeEventListener('pointermove', onPointerMove);
			window.removeEventListener('pointerup', stopResize);
			window.removeEventListener('pointercancel', stopResize);
		};
	});
</script>

<div class="rounded-lg border border-white/15 bg-black/40 p-3">
	<div class="mb-2 flex items-center justify-between gap-3 text-xs text-white/75">
		<div class="font-alagard">{title}</div>
		<div class="font-mono">{Math.round(width)} x {Math.round(height)}</div>
	</div>
	<div class="max-w-full overflow-x-auto overflow-y-hidden pb-1">
		<div
			class="relative rounded-md border border-white/10 bg-black/35"
			style:width={`${width}px`}
			style:height={`${height}px`}
		>
			<div class="h-full w-full overflow-auto p-2">
				{#if children}
					{@render children(width, height)}
				{/if}
			</div>
			<div
				role="button"
				tabindex={0}
				aria-label="Resize panel"
				class="absolute right-1 bottom-1 z-10 h-5 w-5 rounded border border-white/40 bg-black/70 text-white/70 {cursorClass}"
				class:opacity-100={resizing}
				class:opacity-70={!resizing}
				onpointerdown={startResize}
				onkeydown={(event) => {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
					}
				}}
			>
				<div
					class="pointer-events-none absolute right-[2px] bottom-[2px] h-[2px] w-[2px] bg-white/80"
				></div>
				<div
					class="pointer-events-none absolute right-[6px] bottom-[2px] h-[2px] w-[2px] bg-white/60"
				></div>
				<div
					class="pointer-events-none absolute right-[2px] bottom-[6px] h-[2px] w-[2px] bg-white/60"
				></div>
			</div>
		</div>
	</div>
</div>
