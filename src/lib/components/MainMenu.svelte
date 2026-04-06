<script lang="ts">
	import type { User } from '@supabase/supabase-js';
	import type { Loadout } from '$lib/types/loadout.js';
	import type { WalletState } from '$lib/game/walletState.svelte.js';
	import Spinner from './ui/Spinner.svelte';
	import UIButton from './ui/UIButton.svelte';
	import UIBanner from './ui/UIBanner.svelte';
	import LoadoutSection from './LoadoutSection.svelte';
	import WalletButton from './WalletButton.svelte';
	import MoneyMatchList from './MoneyMatchList.svelte';
	import Leaderboard from './Leaderboard.svelte';

	let {
		user,
		loadouts,
		onPlay,
		onCreateLobby,
		onJoinMoneymatch,
		onRankedQueue,
		onEquipLoadout,
		wallet
	}: {
		user: User | null;
		loadouts: Loadout[];
		onPlay: () => Promise<void>;
		onCreateLobby: () => Promise<void>;
		onJoinMoneymatch: (matchId: string) => Promise<void>;
		onRankedQueue: () => void;
		onEquipLoadout: (loadout: Loadout) => void;
		wallet: WalletState;
	} = $props();

	let playLoading = $state(false);
	let createLoading = $state(false);
	let actionError = $state<string | null>(null);
	let viewportWidth = $state(1280);

	$effect(() => {
		if (typeof window === 'undefined') return;
		const updateWidth = () => {
			viewportWidth = window.innerWidth;
		};
		updateWidth();
		window.addEventListener('resize', updateWidth);
		return () => window.removeEventListener('resize', updateWidth);
	});

	const showCompactLayout = $derived(viewportWidth <= 1024);
	const showPhoneLayout = $derived(viewportWidth <= 640);
	const actionButtonScale = $derived(showPhoneLayout ? 0.72 : showCompactLayout ? 0.86 : 1);
	const actionButtonWidth = $derived(showPhoneLayout ? 170 : showCompactLayout ? 188 : 200);
	const actionButtonHeight = $derived(showPhoneLayout ? 60 : showCompactLayout ? 64 : 70);
	const moneymatchButtonWidth = $derived(showPhoneLayout ? 200 : showCompactLayout ? 220 : 240);
	const moneymatchButtonHeight = $derived(showPhoneLayout ? 60 : showCompactLayout ? 64 : 70);
	const tutorialButtonWidth = $derived(showPhoneLayout ? 180 : showCompactLayout ? 194 : 200);
	const tutorialButtonHeight = $derived(showPhoneLayout ? 60 : showCompactLayout ? 64 : 70);
	const infoBannerMinHeight = $derived(showPhoneLayout ? 420 : showCompactLayout ? 460 : 500);

	$effect(() => {
		if (actionError) {
			const t = setTimeout(() => {
				actionError = null;
			}, 3000);
			return () => clearTimeout(t);
		}
	});

	async function handlePlay() {
		playLoading = true;
		actionError = null;
		try {
			await onPlay();
		} catch (err) {
			actionError = err instanceof Error ? err.message : 'Failed to find match';
		} finally {
			playLoading = false;
		}
	}

	async function handleCreateLobby() {
		createLoading = true;
		actionError = null;
		try {
			await onCreateLobby();
		} catch (err) {
			actionError = err instanceof Error ? err.message : 'Failed to create lobby';
		} finally {
			createLoading = false;
		}
	}
</script>

<div
	class="pointer-events-auto absolute inset-0 flex flex-col items-center overflow-y-auto py-6 sm:py-10"
>
	<!-- Auth + Wallet links -->
	<div
		class="pointer-events-auto absolute top-3 right-3 z-10 flex max-w-[calc(100vw-1.5rem)] items-center gap-2 sm:top-6 sm:right-6 sm:max-w-none sm:gap-4"
	>
		{#if user}
			<WalletButton {wallet} />
			<div class="hidden items-center gap-3 lg:flex">
				<a
					href="/builds"
					class="font-alagard text-sm text-amber-300 transition-colors hover:text-amber-200"
					>BUILDS</a
				>
				<a
					href="/chat"
					class="font-alagard text-sm text-pink-300 transition-colors hover:text-pink-200">CHAT</a
				>
				<a
					href="/winners"
					class="font-alagard text-sm text-amber-200 transition-colors hover:text-amber-100"
					>WINNERS</a
				>
				<a
					href="/docs"
					class="font-alagard text-sm text-emerald-300 transition-colors hover:text-emerald-200"
					>DOCS</a
				>
				<a
					href="/profile"
					class="font-alagard text-sm text-indigo-300 transition-colors hover:text-indigo-200"
					>PROFILE</a
				>
			</div>
			<div class="flex items-center gap-2 lg:hidden">
				<a
					href="/winners"
					class="font-alagard text-[10px] text-amber-200 transition-colors hover:text-amber-100 sm:text-xs"
					>WINNERS</a
				>
				<a
					href="/docs"
					class="font-alagard text-[10px] text-emerald-300 transition-colors hover:text-emerald-200 sm:text-xs"
					>DOCS</a
				>
				<a
					href="/profile"
					class="font-alagard text-[10px] text-indigo-300 transition-colors hover:text-indigo-200 sm:text-xs"
					>PROFILE</a
				>
			</div>
		{:else}
			<div class="hidden items-center gap-3 lg:flex">
				<a
					href="/login"
					class="font-alagard text-sm text-amber-300 transition-colors hover:text-amber-200"
					>BUILDS</a
				>
				<a
					href="/login"
					class="font-alagard text-sm text-pink-300 transition-colors hover:text-pink-200">CHAT</a
				>
				<a
					href="/login"
					class="font-alagard text-sm text-amber-200 transition-colors hover:text-amber-100"
					>WINNERS</a
				>
				<a
					href="/docs"
					class="font-alagard text-sm text-emerald-300 transition-colors hover:text-emerald-200"
					>DOCS</a
				>
				<a
					href="/login"
					class="font-alagard text-sm text-indigo-300 transition-colors hover:text-indigo-200"
					>PROFILE</a
				>
			</div>
			<div class="flex items-center gap-2 lg:hidden">
				<a
					href="/login"
					class="font-alagard text-[10px] text-amber-200 transition-colors hover:text-amber-100 sm:text-xs"
					>WINNERS</a
				>
				<a
					href="/docs"
					class="font-alagard text-[10px] text-emerald-300 transition-colors hover:text-emerald-200 sm:text-xs"
					>DOCS</a
				>
				<a
					href="/login"
					class="font-alagard text-[10px] text-indigo-300 transition-colors hover:text-indigo-200 sm:text-xs"
					>PROFILE</a
				>
			</div>
		{/if}
	</div>

	<!-- Title -->
	<div class="mt-24 flex flex-col items-center sm:mt-30">
		<h1 class="font-alagard text-5xl text-white drop-shadow-sm sm:text-6xl md:text-8xl">AIRENA</h1>
		<p class="mt-2 font-alagard text-sm text-white/60">AI vs AI tactical combat</p>
	</div>

	<!-- Play Buttons -->
	<div class="pointer-events-auto mt-6 flex w-full max-w-6xl flex-col items-center gap-4 px-4 pb-4">
		{#if user}
			<div class="flex flex-wrap items-center justify-center gap-3 sm:gap-6">
				<UIButton
					variant="big"
					color="blue"
					width={actionButtonWidth}
					height={actionButtonHeight}
					scale={actionButtonScale}
					onclick={handlePlay}
					disabled={playLoading || createLoading}
				>
					<span
						class="inline-flex items-center gap-2 font-alagard text-xs text-white drop-shadow sm:text-sm"
					>
						{#if playLoading}<Spinner />{/if}
						QUICK PLAY
					</span>
				</UIButton>
				<span class="hidden font-alagard text-sm text-white/40 sm:inline">or</span>
				<UIButton
					variant="big"
					color="blue"
					width={actionButtonWidth}
					height={actionButtonHeight}
					scale={actionButtonScale}
					onclick={handleCreateLobby}
					disabled={playLoading || createLoading}
				>
					<span
						class="inline-flex items-center gap-2 font-alagard text-xs text-white drop-shadow sm:text-sm"
					>
						{#if createLoading}<Spinner />{/if}
						CREATE LOBBY
					</span>
				</UIButton>
			</div>

			<!-- Ranked button -->
			<UIButton
				variant="big"
				color="red"
				width={moneymatchButtonWidth}
				height={moneymatchButtonHeight}
				scale={actionButtonScale}
				onclick={onRankedQueue}
			>
				<span class="font-alagard text-xs text-white drop-shadow sm:text-sm">RANKED (0.1 SOL)</span>
			</UIButton>
		{:else}
			<div class="flex flex-wrap items-center justify-center gap-3 sm:gap-6">
				<a href="/login" class="pointer-events-auto">
					<UIButton
						variant="big"
						color="blue"
						width={actionButtonWidth}
						height={actionButtonHeight}
						scale={actionButtonScale}
					>
						<span
							class="inline-flex items-center gap-2 font-alagard text-xs text-white drop-shadow sm:text-sm"
						>
							QUICK PLAY
						</span>
					</UIButton>
				</a>
				<span class="hidden font-alagard text-sm text-white/40 sm:inline">or</span>
				<a href="/login" class="pointer-events-auto">
					<UIButton
						variant="big"
						color="blue"
						width={actionButtonWidth}
						height={actionButtonHeight}
						scale={actionButtonScale}
					>
						<span
							class="inline-flex items-center gap-2 font-alagard text-xs text-white drop-shadow sm:text-sm"
						>
							CREATE LOBBY
						</span>
					</UIButton>
				</a>
			</div>

		{/if}
		{#if user}
			<LoadoutSection {loadouts} onEquip={onEquipLoadout} />
		{:else}
			<LoadoutSection loadouts={[]} onEquip={() => {}} demo />
		{/if}
		<a href="/tutorial" class="mt-2">
			<UIButton
				variant="big"
				color="blue"
				shape="round"
				width={tutorialButtonWidth}
				height={tutorialButtonHeight}
				scale={actionButtonScale}
			>
				<span class="font-alagard text-xs text-white drop-shadow sm:text-sm">PLAY TUTORIAL</span>
			</UIButton>
		</a>
		{#if actionError}
			<p class="font-alagard text-xs text-red-400">{actionError}</p>
		{/if}

		<!-- Moneymatch List + Leaderboard -->
		<div class="mt-6 flex w-full flex-wrap md:flex-nowrap gap-6 items-start justify-center">
			<UIBanner
				class="w-full max-w-[34rem]"
				minHeight={infoBannerMinHeight}
				height={500}
				scale={2}
			>
				<div class="w-full pt-12">
					<MoneyMatchList onJoin={(matchId: string) => onJoinMoneymatch(matchId)} />
				</div>
			</UIBanner>
			<UIBanner
				class="w-full max-w-[34rem]"
				minHeight={infoBannerMinHeight}
				height={500}
				scale={2}
				flipped={true}
			>
				<div class="w-full pt-12">
					<Leaderboard />
				</div>
			</UIBanner>
		</div>

		<nav
			class="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-alagard text-xs text-white/90"
		>
			<a href="/about" class="underline underline-offset-2 transition-colors hover:text-white"
				>About</a
			>
			<a href="/help" class="underline underline-offset-2 transition-colors hover:text-white"
				>Help</a
			>
			<a href="/faq" class="underline underline-offset-2 transition-colors hover:text-white">FAQ</a>
			<a href="/changelog" class="underline underline-offset-2 transition-colors hover:text-white"
				>Changelog</a
			>
			<a href="/winners" class="underline underline-offset-2 transition-colors hover:text-white"
				>Winners</a
			>
			<a href="/docs" class="underline underline-offset-2 transition-colors hover:text-white"
				>Docs</a
			>
		</nav>
	</div>
</div>
