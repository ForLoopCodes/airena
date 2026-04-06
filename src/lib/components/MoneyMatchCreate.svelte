<script lang="ts">
	import type { WalletState } from '$lib/game/walletState.svelte.js';
	import WalletButton from './WalletButton.svelte';
	import Spinner from './ui/Spinner.svelte';

	let {
		wallet,
		onCreated,
		onCancel
	}: {
		wallet: WalletState;
		onCreated: (matchId: string) => void;
		onCancel: () => void;
	} = $props();

	const PRESETS = [0.1, 0.25, 0.5, 1.0];
	const DEV_FEE_PCT = 2;

	let betAmount = $state(0.1);
	let customAmount = $state('');
	let useCustom = $state(false);
	let creating = $state(false);
	let depositing = $state(false);
	let verifying = $state(false);
	let error = $state<string | null>(null);

	// After match created
	let matchId = $state<string | null>(null);
	let escrowAddress = $state<string | null>(null);

	const effectiveBet = $derived(useCustom ? parseFloat(customAmount) || 0 : betAmount);
	const totalPot = $derived(effectiveBet * 2);
	const devFee = $derived(totalPot * (DEV_FEE_PCT / 100));
	const winnerPayout = $derived(totalPot - devFee);
	const canCreate = $derived(
		wallet.status === 'connected' && effectiveBet >= 0.01 && effectiveBet <= 100
	);

	async function handleCreate() {
		if (!wallet.publicKey) return;
		creating = true;
		error = null;

		try {
			const displayName = 'Player'; // Will be overridden by server
			const res = await fetch('/api/moneymatch', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					displayName,
					betAmountSol: effectiveBet,
					walletAddress: wallet.publicKey
				})
			});

			if (!res.ok) {
				const body = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to create moneymatch');
			}

			const data = await res.json();
			matchId = data.matchId;
			escrowAddress = data.escrowAddress;

			// Auto-send deposit
			await handleDeposit();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to create moneymatch';
		} finally {
			creating = false;
		}
	}

	async function handleDeposit() {
		if (!matchId || !escrowAddress || !wallet.publicKey) return;
		depositing = true;
		error = null;

		try {
			const lamports = Math.round(effectiveBet * 1_000_000_000);
			const txSignature = await wallet.sendSol(escrowAddress, lamports);

			// Verify deposit on server
			verifying = true;
			const res = await fetch(`/api/moneymatch/${matchId}/deposit`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					txSignature,
					walletAddress: wallet.publicKey
				})
			});

			if (!res.ok) {
				const body = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Deposit verification failed');
			}

			onCreated(matchId);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Deposit failed';
		} finally {
			depositing = false;
			verifying = false;
		}
	}
</script>

<div class="absolute inset-0 z-30 flex items-center justify-center bg-black/80 backdrop-blur-sm">
	<div class="flex w-full max-w-sm flex-col gap-5 rounded-lg border border-purple-400/20 bg-gray-900/95 p-6">
		<div class="flex items-center justify-between">
			<h2 class="font-alagard text-xl text-purple-300">CREATE MONEYMATCH</h2>
			<button
				onclick={onCancel}
				class="font-alagard text-sm text-white/40 transition-colors hover:text-white"
			>
				CLOSE
			</button>
		</div>

		<!-- Wallet -->
		{#if wallet.status !== 'connected'}
			<div class="flex flex-col items-center gap-3 py-4">
				<p class="font-alagard text-sm text-white/60">Connect your wallet to continue</p>
				<WalletButton {wallet} />
			</div>
		{:else}
			<!-- Bet Amount -->
			<div class="flex flex-col gap-2">
				<span class="font-alagard text-xs text-white/60">BET AMOUNT (SOL)</span>
				<div class="flex gap-2">
					{#each PRESETS as preset}
						<button
							onclick={() => {
								betAmount = preset;
								useCustom = false;
							}}
							class="flex-1 rounded border px-2 py-1.5 font-alagard text-sm transition-colors {!useCustom && betAmount === preset
								? 'border-purple-400 bg-purple-600 text-white'
								: 'border-white/20 bg-white/5 text-white/70 hover:bg-white/10'}"
						>
							{preset}
						</button>
					{/each}
				</div>
				<div class="flex items-center gap-2">
					<input
						type="number"
						step="0.01"
						min="0.01"
						max="100"
						placeholder="Custom amount"
						bind:value={customAmount}
						onfocus={() => {
							useCustom = true;
						}}
						class="flex-1 rounded border border-white/20 bg-white/5 px-3 py-1.5 font-alagard text-sm text-white placeholder:text-white/30 focus:border-purple-400 focus:outline-none"
					/>
				</div>
			</div>

			<!-- Fee Breakdown -->
			<div class="flex flex-col gap-1 rounded border border-white/10 bg-white/5 p-3">
				<div class="flex justify-between font-alagard text-xs">
					<span class="text-white/50">Your bet</span>
					<span class="text-white">{effectiveBet.toFixed(4)} SOL</span>
				</div>
				<div class="flex justify-between font-alagard text-xs">
					<span class="text-white/50">Total pot (x2)</span>
					<span class="text-white">{totalPot.toFixed(4)} SOL</span>
				</div>
				<div class="flex justify-between font-alagard text-xs">
					<span class="text-white/50">{DEV_FEE_PCT}% fee</span>
					<span class="text-red-400">-{devFee.toFixed(4)} SOL</span>
				</div>
				<hr class="border-white/10" />
				<div class="flex justify-between font-alagard text-sm">
					<span class="text-white/70">Winner gets</span>
					<span class="text-green-400">{winnerPayout.toFixed(4)} SOL</span>
				</div>
			</div>

			<!-- Action Button -->
			<button
				onclick={handleCreate}
				disabled={!canCreate || creating || depositing}
				class="rounded border border-purple-400/30 bg-purple-600 px-6 py-3 font-alagard text-sm text-white shadow-lg transition-colors hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
			>
				<span class="inline-flex items-center gap-2">
					{#if creating || depositing || verifying}
						<Spinner />
					{/if}
					{#if verifying}
						VERIFYING DEPOSIT...
					{:else if depositing}
						SENDING SOL...
					{:else if creating}
						CREATING...
					{:else}
						CREATE & DEPOSIT {effectiveBet.toFixed(2)} SOL
					{/if}
				</span>
			</button>
		{/if}

		{#if error}
			<p class="font-alagard text-xs text-red-400">{error}</p>
		{/if}
	</div>
</div>
