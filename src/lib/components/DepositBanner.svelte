<script lang="ts">
	import type { WalletState } from '$lib/game/walletState.svelte.js';
	import type { LobbyMoneyMatchInfo } from '$lib/types/protocol.js';
	import WalletButton from './WalletButton.svelte';
	import Spinner from './ui/Spinner.svelte';

	let {
		wallet,
		moneymatch,
		playerSlot,
		matchId,
		onDepositVerified
	}: {
		wallet: WalletState;
		moneymatch: LobbyMoneyMatchInfo;
		playerSlot: 'A' | 'B';
		matchId: string;
		onDepositVerified?: (txSignature: string, escrowStatus: string) => void;
	} = $props();

	type DepositPhase = 'idle' | 'sending' | 'verifying' | 'confirmed';
	let depositPhase = $state<DepositPhase>('idle');
	let myTxSignature = $state<string | null>(null);
	let error = $state<string | null>(null);

	const network = import.meta.env.VITE_SOLANA_NETWORK as string;
	const clusterParam = network === 'devnet' ? '?cluster=devnet' : '';

	const betSol = $derived(moneymatch.betAmountLamports / 1_000_000_000);
	const myDeposited = $derived(
		playerSlot === 'A' ? moneymatch.playerADeposited : moneymatch.playerBDeposited
	);
	const opponentDeposited = $derived(
		playerSlot === 'A' ? moneymatch.playerBDeposited : moneymatch.playerADeposited
	);
	const myTxSig = $derived(
		myTxSignature ?? (playerSlot === 'A' ? moneymatch.playerATxSignature : moneymatch.playerBTxSignature)
	);
	const opponentTxSig = $derived(
		playerSlot === 'A' ? moneymatch.playerBTxSignature : moneymatch.playerATxSignature
	);

	function truncateSig(sig: string): string {
		return sig.slice(0, 8) + '...' + sig.slice(-8);
	}

	function explorerTxUrl(sig: string): string {
		return `https://explorer.solana.com/tx/${sig}${clusterParam}`;
	}

	function explorerAddressUrl(address: string): string {
		return `https://explorer.solana.com/address/${address}${clusterParam}`;
	}

	async function handleDeposit() {
		if (!wallet.publicKey) return;
		depositPhase = 'sending';
		error = null;

		try {
			if (!moneymatch.escrowAddress) throw new Error('Escrow address not available');

			const lamports = moneymatch.betAmountLamports;
			myTxSignature = await wallet.sendSol(moneymatch.escrowAddress, lamports);

			depositPhase = 'verifying';

			const verifyRes = await fetch(`/api/moneymatch/${matchId}/deposit`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					txSignature: myTxSignature,
					walletAddress: wallet.publicKey
				})
			});

			if (!verifyRes.ok) {
				const body = await verifyRes.json().catch(() => null);
				throw new Error(body?.error ?? 'Deposit verification failed');
			}

			const data = await verifyRes.json();
			depositPhase = 'confirmed';
			onDepositVerified?.(myTxSignature, data.escrowStatus ?? moneymatch.escrowStatus);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Deposit failed';
			if (depositPhase !== 'confirmed') depositPhase = 'idle';
		}
	}
</script>

<div class="rounded border border-purple-400/20 bg-purple-900/30 p-3">
	<div class="mb-2 flex items-center justify-between">
		<span class="font-alagard text-xs text-purple-300">MONEYMATCH: {betSol} SOL</span>
		<span class="font-alagard text-xs {moneymatch.escrowStatus === 'funded' ? 'text-green-400' : 'text-yellow-400'}">
			{moneymatch.escrowStatus === 'funded' ? 'FUNDED' : 'AWAITING DEPOSITS'}
		</span>
	</div>

	<!-- Deposit statuses -->
	<div class="flex items-center gap-4">
		<!-- My deposit -->
		<div class="flex items-center gap-1">
			<span class="font-alagard text-xs text-white/50">You:</span>
			{#if myDeposited || depositPhase === 'confirmed'}
				<span class="font-alagard text-xs text-green-400">DEPOSITED</span>
			{:else if depositPhase === 'sending'}
				<span class="inline-flex items-center gap-1 font-alagard text-xs text-yellow-400"><Spinner />SENDING SOL...</span>
			{:else if depositPhase === 'verifying'}
				<span class="inline-flex items-center gap-1 font-alagard text-xs text-yellow-400"><Spinner />VERIFYING...</span>
			{:else if wallet.status !== 'connected'}
				<WalletButton {wallet} />
			{:else}
				<button
					onclick={handleDeposit}
					class="rounded border border-purple-400/30 bg-purple-600 px-3 py-1 font-alagard text-xs text-white transition-colors hover:bg-purple-500"
				>
					DEPOSIT {betSol} SOL
				</button>
			{/if}
		</div>

		<!-- Opponent deposit -->
		<div class="flex items-center gap-1">
			<span class="font-alagard text-xs text-white/50">Opponent:</span>
			{#if opponentDeposited}
				<span class="font-alagard text-xs text-green-400">DEPOSITED</span>
			{:else}
				<span class="font-alagard text-xs text-yellow-400">WAITING...</span>
			{/if}
		</div>
	</div>

	{#if error}
		<p class="mt-2 font-alagard text-xs text-red-400">{error}</p>
	{/if}

	<!-- Transaction details -->
	{#if myTxSig || opponentTxSig || moneymatch.escrowAddress}
		<div class="mt-2 space-y-1 border-t border-purple-400/10 pt-2">
			{#if moneymatch.escrowAddress}
				<div class="flex items-center gap-1">
					<span class="font-mono text-[10px] text-white/40">Escrow:</span>
					<a
						href={explorerAddressUrl(moneymatch.escrowAddress)}
						target="_blank"
						rel="noopener noreferrer"
						class="font-mono text-[10px] text-purple-400 underline hover:text-purple-300"
					>{truncateSig(moneymatch.escrowAddress)}</a>
				</div>
			{/if}
			{#if myTxSig}
				<div class="flex items-center gap-1">
					<span class="font-mono text-[10px] text-white/40">Your tx:</span>
					<a
						href={explorerTxUrl(myTxSig)}
						target="_blank"
						rel="noopener noreferrer"
						class="font-mono text-[10px] text-purple-400 underline hover:text-purple-300"
					>{truncateSig(myTxSig)}</a>
				</div>
			{/if}
			{#if opponentTxSig}
				<div class="flex items-center gap-1">
					<span class="font-mono text-[10px] text-white/40">Opponent tx:</span>
					<a
						href={explorerTxUrl(opponentTxSig)}
						target="_blank"
						rel="noopener noreferrer"
						class="font-mono text-[10px] text-purple-400 underline hover:text-purple-300"
					>{truncateSig(opponentTxSig)}</a>
				</div>
			{/if}
		</div>
	{/if}
</div>
