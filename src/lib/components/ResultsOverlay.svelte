<script lang="ts">
	import type { MatchState } from '$lib/game/matchState.svelte.js';
	import UIBar from './ui/UIBar.svelte';

	let {
		matchState,
		matchId,
		onPlayAgain
	}: {
		matchState: MatchState;
		matchId: string;
		onPlayAgain: () => void;
	} = $props();

	const winnerText = $derived(
		matchState.winner === 'draw'
			? 'DRAW'
			: matchState.winner === 'A'
				? 'TEAM A WINS!'
				: 'TEAM B WINS!'
	);

	const winnerColor = $derived(
		matchState.winner === 'A'
			? 'text-blue-400'
			: matchState.winner === 'B'
				? 'text-red-400'
				: 'text-yellow-400'
	);

	const survivingA = $derived(matchState.aliveUnitsA.length);
	const survivingB = $derived(matchState.aliveUnitsB.length);
</script>

<div class="absolute inset-0 flex items-center justify-center bg-black/70 backdrop-blur-sm">
	<div class="flex w-full max-w-lg flex-col items-center gap-6 px-4">
		<!-- Winner banner -->
		<h1 class="font-alagard text-4xl drop-shadow-lg sm:text-5xl {winnerColor}">
			{winnerText}
		</h1>

		{#if matchState.winCondition}
			<p class="font-alagard text-sm text-white/60">
				{matchState.winCondition === 'tower_destroyed'
					? 'Tower Destroyed'
					: matchState.winCondition === 'timeout_tower_hp'
						? 'Timeout - Tower HP'
						: matchState.winCondition === 'timeout_unit_hp'
							? 'Timeout - Unit HP'
							: 'Draw'}
			</p>
		{/if}

		<!-- Tower HP comparison -->
		<div class="flex w-full items-center gap-4">
			<div class="flex-1">
				<div class="mb-1 text-center font-alagard text-xs text-blue-300">
					Tower A: {matchState.towerA.hp} HP
				</div>
				<UIBar size="small" value={matchState.towerA.hp / 100} width={200} />
			</div>
			<span class="font-alagard text-sm text-white/40">VS</span>
			<div class="flex-1">
				<div class="mb-1 text-center font-alagard text-xs text-red-300">
					Tower B: {matchState.towerB.hp} HP
				</div>
				<UIBar size="small" value={matchState.towerB.hp / 100} width={200} />
			</div>
		</div>

		<!-- Stats -->
		<div class="flex w-full justify-around">
			<div class="text-center">
				<div class="font-alagard text-xs text-white/40">SURVIVING UNITS</div>
				<div class="font-alagard text-lg text-blue-300">{survivingA}</div>
				<div class="font-alagard text-xs text-white/40">Team A</div>
			</div>
			<div class="text-center">
				<div class="font-alagard text-xs text-white/40">EFFICIENCY</div>
				<div class="flex gap-4">
					<div>
						<div class="font-alagard text-lg text-blue-300">
							{matchState.efficiencyA.toFixed(0)}
						</div>
						<div class="font-alagard text-xs text-white/40">A</div>
					</div>
					<div>
						<div class="font-alagard text-lg text-red-300">{matchState.efficiencyB.toFixed(0)}</div>
						<div class="font-alagard text-xs text-white/40">B</div>
					</div>
				</div>
			</div>
			<div class="text-center">
				<div class="font-alagard text-xs text-white/40">SURVIVING UNITS</div>
				<div class="font-alagard text-lg text-red-300">{survivingB}</div>
				<div class="font-alagard text-xs text-white/40">Team B</div>
			</div>
		</div>

		<!-- Moneymatch payout info -->
		{#if matchState.moneymatchResult}
			{@const mm = matchState.moneymatchResult}
			<div class="w-full rounded border border-purple-400/20 bg-purple-900/30 p-4">
				<h3 class="mb-2 text-center font-alagard text-sm text-purple-300">MONEYMATCH</h3>
				<div class="flex flex-col gap-1">
					<div class="flex justify-between font-alagard text-xs">
						<span class="text-white/50">Total Pot</span>
						<span class="text-white">{(mm.totalPotLamports / 1_000_000_000).toFixed(4)} SOL</span>
					</div>
					<div class="flex justify-between font-alagard text-xs">
						<span class="text-white/50">Dev Fee (2%)</span>
						<span class="text-red-400">-{(mm.devFeeLamports / 1_000_000_000).toFixed(4)} SOL</span>
					</div>
					{#if matchState.winner !== 'draw'}
						<div class="flex justify-between font-alagard text-sm">
							<span class="text-white/70">Winner Payout</span>
							<span class="text-green-400"
								>{(mm.winnerPayoutLamports / 1_000_000_000).toFixed(4)} SOL</span
							>
						</div>
					{:else}
						<div class="flex justify-between font-alagard text-sm">
							<span class="text-white/70">Refunded</span>
							<span class="text-yellow-400"
								>{(mm.betAmountLamports / 1_000_000_000).toFixed(4)} SOL each</span
							>
						</div>
					{/if}
					{#if mm.payoutTxSignature}
						<a
							href="https://explorer.solana.com/tx/{mm.payoutTxSignature}{import.meta.env
								.VITE_SOLANA_NETWORK === 'devnet'
								? '?cluster=devnet'
								: ''}"
							target="_blank"
							rel="noopener noreferrer"
							class="mt-1 text-center font-mono text-xs text-purple-400 underline hover:text-purple-300"
						>
							View on Explorer
						</a>
					{/if}
				</div>
			</div>
		{/if}

		<!-- Play Again -->
		<div class="mt-4 flex gap-4">
			<a
				href="/match/{matchId}/replay"
				class="rounded-lg border border-indigo-400/30 bg-indigo-600 px-6 py-3 font-alagard text-lg text-white shadow-lg transition-colors hover:bg-indigo-500 active:bg-indigo-700"
			>
				WATCH REPLAY
			</a>
			<button
				onclick={onPlayAgain}
				class="rounded-lg border border-blue-400/30 bg-blue-600 px-8 py-3 font-alagard text-lg text-white shadow-lg transition-colors hover:bg-blue-500 active:bg-blue-700"
			>
				PLAY AGAIN
			</button>
		</div>
	</div>
</div>
