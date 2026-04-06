<script lang="ts">
	// Shared build card component for gallery display
	// Shows build info, units, vote controls, and copy-to-loadout action

	import UIButton from '$lib/components/ui/UIButton.svelte';
	import type { SharedBuild } from '$lib/server/builds.js';

	let {
		build,
		canVote = true,
		onvote,
		oncopy
	}: {
		build: SharedBuild;
		canVote?: boolean;
		onvote?: (buildId: string, voteType: 1 | -1 | 0) => void;
		oncopy?: (build: SharedBuild) => void;
	} = $props();

	const unitClasses = $derived(build.units.map((u) => u.unitClass).join(', '));
	const voteColor = $derived(
		build.userVote === 1
			? 'text-green-600'
			: build.userVote === -1
				? 'text-red-600'
				: 'text-neutral-700'
	);

	function handleUpvote() {
		if (!canVote) return;
		onvote?.(build.id, build.userVote === 1 ? 0 : 1);
	}

	function handleDownvote() {
		if (!canVote) return;
		onvote?.(build.id, build.userVote === -1 ? 0 : -1);
	}
</script>

<div class="rounded-xl bg-black/10 p-4">
	<div class="flex items-start justify-between gap-3">
		<div class="flex-1">
			<h3 class="font-alagard text-lg text-neutral-900">{build.title}</h3>
			<p class="text-xs text-neutral-600">by {build.ownerName}</p>
			{#if build.description}
				<p class="mt-1 line-clamp-2 text-sm text-neutral-700">{build.description}</p>
			{/if}
			<div class="mt-2 flex flex-wrap gap-1">
				<span class="rounded bg-blue-100 px-2 py-0.5 text-[10px] text-blue-800">{build.model}</span>
				<span class="rounded bg-purple-100 px-2 py-0.5 text-[10px] text-purple-800"
					>{unitClasses}</span
				>
			</div>
		</div>

		<div class="flex flex-col items-center gap-1">
			{#if canVote}
				<button
					class="text-lg transition-transform hover:scale-110 {build.userVote === 1
						? 'text-green-600'
						: 'text-neutral-400'}"
					onclick={handleUpvote}
				>
					+
				</button>
			{/if}
			<span class="font-alagard text-sm {voteColor}">{build.voteCount}</span>
			{#if canVote}
				<button
					class="text-lg transition-transform hover:scale-110 {build.userVote === -1
						? 'text-red-600'
						: 'text-neutral-400'}"
					onclick={handleDownvote}
				>
					-
				</button>
			{/if}
		</div>
	</div>

	<div class="mt-3 flex justify-end">
		<UIButton variant="tiny" color="blue" scale={2} onclick={() => oncopy?.(build)}>
			<span class="font-alagard text-[10px] text-white">COPY</span>
		</UIButton>
	</div>
</div>
