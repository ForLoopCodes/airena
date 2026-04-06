<script lang="ts">
	import type { DisplayEvent } from '$lib/game/matchState.svelte.js';

	let {
		events,
		clickable = false,
		selectedSequenceId = null,
		onEventClick
	}: {
		events: DisplayEvent[];
		clickable?: boolean;
		selectedSequenceId?: number | null;
		onEventClick?: (event: DisplayEvent) => void;
	} = $props();

	let scrollContainer: HTMLDivElement | undefined = $state(undefined);

	const typeColors: Record<DisplayEvent['type'], string> = {
		death: 'text-red-400',
		ability: 'text-purple-400',
		action: 'text-white/90',
		round: 'text-yellow-400',
		system: 'text-gray-400'
	};

	$effect(() => {
		if (scrollContainer && events.length > 0) {
			scrollContainer.scrollTop = scrollContainer.scrollHeight;
		}
	});
</script>

<div
	bind:this={scrollContainer}
	class="flex max-h-full flex-col gap-0.5 overflow-y-auto px-2 py-1 text-xs"
>
	{#each events as event, idx (`${event.sequenceId}-${idx}`)}
		<button
			type="button"
			disabled={!clickable || !onEventClick}
			onclick={() => onEventClick?.(event)}
			class="w-full rounded px-1 py-0.5 text-left leading-tight transition-colors disabled:cursor-default disabled:bg-transparent
				{selectedSequenceId === event.sequenceId ? 'bg-white/15' : 'hover:bg-white/5'} {typeColors[
				event.type
			] ?? 'text-white/90'}"
		>
			{event.text}
		</button>
	{/each}
</div>
