<script lang="ts">
	import type { WalletState } from '$lib/game/walletState.svelte.js';
	import WalletButton from './WalletButton.svelte';
	import Spinner from './ui/Spinner.svelte';

	let {
		wallet,
		displayName,
		onMatchFound,
		onCancel
	}: {
		wallet: WalletState;
		displayName: string;
		onMatchFound: (matchId: string) => void;
		onCancel: () => void;
	} = $props();

	const RANKED_BET_SOL = 0.1;

	let searching = $state(false);
	let joining = $state(false);
	let error = $state<string | null>(null);
	let currentRating = $state<number | null>(null);
	let queuePosition = $state<number | null>(null);
	let eventSource = $state<EventSource | null>(null);

	const canQueue = $derived(wallet.status === 'connected' && !searching && !joining);

	async function handleFindMatch() {
		if (!wallet.publicKey) return;
		joining = true;
		error = null;

		try {
			const res = await fetch('/api/ranked/queue', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					displayName,
					walletAddress: wallet.publicKey
				})
			});

			if (!res.ok) {
				const body = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to join ranked queue');
			}

			const data = await res.json();
			currentRating = data.rating;
			searching = true;

			// Connect SSE stream
			connectStream();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to join queue';
		} finally {
			joining = false;
		}
	}

	function connectStream() {
		const es = new EventSource('/api/ranked/queue/stream');
		eventSource = es;

		es.addEventListener('queue_joined', (event) => {
			const data = JSON.parse(event.data);
			queuePosition = data.position;
			if (data.rating) currentRating = data.rating;
		});

		es.addEventListener('queue_position', (event) => {
			const data = JSON.parse(event.data);
			queuePosition = data.position;
		});

		es.addEventListener('match_found', (event) => {
			const data = JSON.parse(event.data);
			cleanup();
			onMatchFound(data.matchId);
		});

		es.onerror = () => {
			// SSE reconnects automatically
		};
	}

	async function handleCancel() {
		cleanup();
		try {
			await fetch('/api/ranked/queue', { method: 'DELETE' });
		} catch {
			// ignore
		}
		onCancel();
	}

	function cleanup() {
		if (eventSource) {
			eventSource.close();
			eventSource = null;
		}
		searching = false;
		queuePosition = null;
	}
</script>

<div class="absolute inset-0 z-30 flex items-center justify-center bg-black/80 backdrop-blur-sm">
	<div
		class="flex w-full max-w-sm flex-col gap-5 rounded-lg border border-amber-400/20 bg-gray-900/95 p-6"
	>
		<div class="flex items-center justify-between">
			<h2 class="font-alagard text-xl text-amber-300">RANKED MATCH</h2>
			<button
				onclick={handleCancel}
				class="font-alagard text-sm text-white/40 transition-colors hover:text-white"
			>
				CLOSE
			</button>
		</div>

		{#if wallet.status !== 'connected'}
			<div class="flex flex-col items-center gap-3 py-4">
				<p class="font-alagard text-sm text-white/60">Connect your wallet to play ranked</p>
				<WalletButton {wallet} />
			</div>
		{:else if searching}
			<!-- Searching state -->
			<div class="flex flex-col items-center gap-4 py-6">
				<Spinner />
				<p class="font-alagard text-sm text-amber-200">Searching for opponent...</p>
				{#if queuePosition !== null}
					<p class="font-alagard text-xs text-white/50">Queue position: {queuePosition}</p>
				{/if}
				{#if currentRating !== null}
					<p class="font-alagard text-xs text-white/40">Your rating: {currentRating}</p>
				{/if}
				<button
					onclick={handleCancel}
					class="mt-2 rounded border border-red-400/30 px-4 py-2 font-alagard text-xs text-red-300 transition-colors hover:bg-red-900/20"
				>
					CANCEL
				</button>
			</div>
		{:else}
			<!-- Pre-queue state -->
			<div class="flex flex-col gap-4">
				<div class="rounded border border-white/10 bg-white/5 p-3">
					<div class="flex justify-between font-alagard text-xs">
						<span class="text-white/50">Entry fee</span>
						<span class="text-white">{RANKED_BET_SOL} SOL</span>
					</div>
					<div class="mt-1 flex justify-between font-alagard text-xs">
						<span class="text-white/50">Total pot</span>
						<span class="text-white">{(RANKED_BET_SOL * 2).toFixed(2)} SOL</span>
					</div>
					<div class="mt-1 flex justify-between font-alagard text-xs">
						<span class="text-white/50">2% fee</span>
						<span class="text-red-400">-{(RANKED_BET_SOL * 2 * 0.02).toFixed(4)} SOL</span>
					</div>
					<hr class="my-2 border-white/10" />
					<div class="flex justify-between font-alagard text-sm">
						<span class="text-white/70">Winner gets</span>
						<span class="text-green-400"
							>{(RANKED_BET_SOL * 2 * 0.98).toFixed(4)} SOL</span
						>
					</div>
				</div>

				<div class="rounded border border-white/10 bg-white/5 p-3">
					<div class="font-alagard text-[10px] text-white/40">MATCHMAKING</div>
					<p class="mt-1 font-alagard text-xs text-white/70">
						Matched by Glicko-2 rating. Wins and losses update your ranking on the leaderboard.
					</p>
				</div>

				<button
					onclick={handleFindMatch}
					disabled={!canQueue}
					class="rounded border border-amber-400/30 bg-amber-600 px-6 py-3 font-alagard text-sm text-white shadow-lg transition-colors hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span class="inline-flex items-center gap-2">
						{#if joining}
							<Spinner />
							JOINING QUEUE...
						{:else}
							FIND RANKED MATCH
						{/if}
					</span>
				</button>
			</div>
		{/if}

		{#if error}
			<p class="font-alagard text-xs text-red-400">{error}</p>
		{/if}
	</div>
</div>
