<script lang="ts">
	import { onMount } from 'svelte';
	import Spinner from './ui/Spinner.svelte';

	type LeaderboardEntry = {
		rank: number;
		walletAddress: string;
		displayName: string;
		rating: number;
		rankedWins: number;
		rankedLosses: number;
	};

	let entries = $state<LeaderboardEntry[]>([]);
	let loading = $state(true);

	function rankStyle(rank: number): string {
		if (rank === 1) return 'text-yellow-600';
		if (rank === 2) return 'text-gray-600';
		if (rank === 3) return 'text-amber-800';
		return 'text-black/60';
	}

	onMount(async () => {
		try {
			const res = await fetch('/api/leaderboard?limit=10');
			if (res.ok) {
				const data = await res.json();
				entries = data.entries;
			}
		} finally {
			loading = false;
		}
	});
</script>

<div class="w-full max-w-md px-1 sm:px-0">
	<h2 class="mb-3 font-alagard text-base text-black sm:text-lg">RANKED LEADERBOARD</h2>
	{#if loading}
		<div class="flex justify-center py-4"><Spinner /></div>
	{:else if entries.length === 0}
		<p class="font-alagard text-xs text-black/40 sm:text-sm">No ranked matches played yet</p>
	{:else}
		<div class="flex flex-col gap-1">
			<div
				class="flex items-center gap-2 px-2 font-alagard text-[10px] text-black/40 sm:gap-3 sm:text-xs"
			>
				<span class="w-6">#</span>
				<span class="flex-1">PLAYER</span>
				<span class="w-12 text-right">RATING</span>
				<span class="w-14 text-right">W/L</span>
			</div>
			{#each entries as entry (entry.rank)}
				<div
					class="flex items-center gap-2 rounded px-2 py-1.5 transition-colors hover:bg-black/5 sm:gap-3"
				>
					<span class="w-6 font-alagard text-xs sm:text-sm {rankStyle(entry.rank)}"
						>{entry.rank}</span
					>
					<span class="flex-1 font-alagard text-[10px] text-black/70 sm:text-xs">
						{entry.displayName}
					</span>
					<span class="w-12 text-right font-alagard text-[10px] text-black/80 sm:text-xs">
						{entry.rating}
					</span>
					<span class="w-14 text-right font-mono text-[10px] text-black/60 sm:text-xs">
						{entry.rankedWins}-{entry.rankedLosses}
					</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
