<script lang="ts">
	import { onMount } from 'svelte';
	import Spinner from './ui/Spinner.svelte';

	type OpenMoneymatch = {
		matchId: string;
		betAmountSol: number;
		creatorDisplayName: string;
		createdAt: string;
		hasOpponent: boolean;
	};

	let {
		onJoin
	}: {
		onJoin: (matchId: string, betAmountSol: number) => void;
	} = $props();

	let matches = $state<OpenMoneymatch[]>([]);
	let loading = $state(true);

	function timeAgo(dateStr: string): string {
		const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
		if (seconds < 60) return `${seconds}s ago`;
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.floor(minutes / 60);
		return `${hours}h ago`;
	}

	onMount(async () => {
		try {
			const res = await fetch('/api/moneymatch');
			if (res.ok) {
				const data = await res.json();
				matches = data.matches;
			}
		} finally {
			loading = false;
		}
	});
</script>

<div class="w-full max-w-md px-1 sm:px-0">
	<h2 class="mb-3 font-alagard text-base text-black sm:text-lg">MONEYMATCHES</h2>
	{#if loading}
		<div class="flex justify-center py-4"><Spinner /></div>
	{:else if matches.length === 0}
		<p class="font-alagard text-xs text-black/40 sm:text-sm">No open moneymatches</p>
	{:else}
		<div class="flex flex-col gap-2">
			{#each matches as match}
				<div class="flex items-center justify-between rounded px-2 py-2 sm:px-3">
					<div class="flex flex-col">
						<span class="font-alagard text-xs text-black sm:text-sm">
							{match.betAmountSol} SOL
						</span>
						<span class="font-alagard text-[10px] text-black/50 sm:text-xs">
							{match.creatorDisplayName} &middot; {timeAgo(match.createdAt)}
						</span>
					</div>
					{#if !match.hasOpponent}
						<button
							onclick={() => onJoin(match.matchId, match.betAmountSol)}
							class="rounded px-3 py-1.5 font-alagard text-[10px] text-black transition-colors hover:underline sm:px-4 sm:text-xs"
						>
							JOIN
						</button>
					{:else}
						<span class="font-alagard text-[10px] text-black sm:text-xs">FULL</span>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>
