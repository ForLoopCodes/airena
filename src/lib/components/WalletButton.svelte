<script lang="ts">
	import type { WalletState } from '$lib/game/walletState.svelte.js';
	import UIButton from './ui/UIButton.svelte';

	let { wallet }: { wallet: WalletState } = $props();

	let showDropdown = $state(false);

	function truncateAddress(address: string): string {
		return `${address.slice(0, 4)}...${address.slice(-4)}`;
	}

	async function handleSelect(walletName: string) {
		showDropdown = false;
		await wallet.connect(walletName);
	}

	async function toggleDropdown() {
		if (!showDropdown) {
			await wallet.refreshWallets();
		}
		showDropdown = !showDropdown;
	}
</script>

<div class="relative">
	{#if wallet.status === 'connected' && wallet.publicKey}
		<div class="flex flex-col items-end gap-1">
			<div class="flex items-center gap-3">
				<span class="font-alagard text-sm text-green-400 drop-shadow">
					{truncateAddress(wallet.publicKey)}
				</span>
				<UIButton
					variant="big"
					color="red"
					scale={0.5}
					width={120}
					height={40}
					onclick={() => wallet.disconnect()}
				>
					<span class="font-alagard text-xs text-white drop-shadow">DISCONNECT</span>
				</UIButton>
			</div>
		</div>
	{:else if wallet.status === 'connecting'}
		<UIButton variant="big" color="blue" disabled scale={0.5} width={120} height={40}>
			<span class="font-alagard text-xs text-white/50">CONNECTING...</span>
		</UIButton>
	{:else}
		<UIButton
			variant="big"
			color="blue"
			scale={0.5}
			width={120}
			height={40}
			onclick={toggleDropdown}
		>
			<span class="font-alagard text-xs text-white drop-shadow">CHOOSE WALLET</span>
		</UIButton>
		{#if showDropdown}
			<div
				class="absolute top-full right-0 z-20 mt-0 flex w-full flex-col rounded-lg border border-white/10 bg-neutral-900/55 p-1 shadow-2xl backdrop-blur-md"
			>
				{#if wallet.availableWallets.length === 0}
					<div class="px-4 py-1 font-alagard text-xs text-white/40">No wallets found</div>
				{:else}
					{#each wallet.availableWallets as walletName}
						<button
							onclick={() => handleSelect(walletName)}
							class="w-full rounded-md px-4 py-1 text-left font-alagard text-xs text-white/80 transition-all hover:text-white active:scale-95"
						>
							{walletName}
						</button>
					{/each}
				{/if}
			</div>
		{/if}
	{/if}
	{#if wallet.error}
		<p class="absolute top-full right-0 mt-1 font-alagard text-xs text-red-400">
			{wallet.error}
		</p>
	{/if}
</div>
