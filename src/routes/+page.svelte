<script lang="ts">
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import MainMenu from '$lib/components/MainMenu.svelte';
	import MoneyMatchCreate from '$lib/components/MoneyMatchCreate.svelte';
	import RankedQueue from '$lib/components/RankedQueue.svelte';
	import { createAppState } from '$lib/game/appState.svelte.js';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { createWalletState } from '$lib/game/walletState.svelte.js';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import { goto, replaceState } from '$app/navigation';
	import type { PlacedSprite } from '$lib/game/types';
	import type { Loadout } from '$lib/types/loadout.js';

	let { data } = $props();

	const appState = createAppState();
	let equippedLoadout = $state<Loadout | null>(null);
	const matchState = createMatchState();
	const controller = createAnimationController(matchState);
	const walletState = createWalletState();
	let showMoneyMatchCreate = $state(false);
	let showRankedQueue = $state(false);
	let mapCanvasRef = $state<{
		getUnitScreenAnchor: (unitId: string) => { x: number; y: number } | null;
	} | null>(null);
	const showBackControl = $derived(showMoneyMatchCreate || showRankedQueue);
	const backControlLabel = $derived(showMoneyMatchCreate || showRankedQueue ? 'BACK' : 'HOME');

	$effect(() => {
		if (!data.pendingMatch) return;
		const { matchId, slot, spectate } = data.pendingMatch;

		if ((slot === 'A' || slot === 'B') && data.user) {
			goto(`/match/${matchId}`, { replaceState: true });
		} else if (spectate) {
			goto(`/match/${matchId}`, { replaceState: true });
		}

		replaceState('/', {});
		data.pendingMatch = null;
	});

	const demoScene = $derived(buildSceneFromMapState(data.map, data.seed));

	function centeredSprite(
		atlasName: string,
		frameCount: number,
		frameSize: number,
		tileCol: number,
		tileRow: number
	): PlacedSprite {
		const tileCenterX = tileCol * 64 + 32;
		const tileCenterY = tileRow * 64 + 32;
		return {
			animation: createAnimation(atlasName, frameCount),
			x: tileCenterX - frameSize / 2,
			y: tileCenterY - frameSize / 2,
			width: frameSize,
			height: frameSize
		};
	}

	const demoSprites: PlacedSprite[] = [
		centeredSprite('redWarriorIdle', 8, 192, 1, 1),
		centeredSprite('blueArcherAttack', 8, 192, 2, 2),
		centeredSprite('redMonkRun', 4, 192, 3, 3)
	];

	async function handleQuickPlay() {
		if (!data.user) return;
		const displayName = data.user.email?.split('@')[0] ?? 'Player';

		const res = await fetch('/api/match/quick-play', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ displayName })
		});

		if (!res.ok) {
			const body: { error?: string } | null = await res.json().catch(() => null);
			throw new Error(body?.error ?? 'Failed to find match');
		}

		const { matchId } = await res.json();
		await goto(`/match/${matchId}`);
	}

	async function handleCreateLobby() {
		if (!data.user) return;
		const displayName = data.user.email?.split('@')[0] ?? 'Player';

		const res = await fetch('/api/match', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ displayName })
		});

		if (!res.ok) {
			const body: { error?: string } | null = await res.json().catch(() => null);
			throw new Error(body?.error ?? 'Failed to create lobby');
		}

		const { matchId } = await res.json();
		await goto(`/match/${matchId}`);
	}

	function handleBackControl() {
		if (showMoneyMatchCreate) {
			showMoneyMatchCreate = false;
			return;
		}
		if (showRankedQueue) {
			showRankedQueue = false;
			return;
		}
	}

	async function handleJoinMoneymatch(matchId: string) {
		if (!data.user || !walletState.publicKey) return;
		const displayName = data.user.email?.split('@')[0] ?? 'Player';

		const res = await fetch(`/api/moneymatch/${matchId}/join`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ displayName, walletAddress: walletState.publicKey })
		});

		if (!res.ok) {
			const body = await res.json().catch(() => null);
			throw new Error(body?.error ?? 'Failed to join moneymatch');
		}

		await goto(`/match/${matchId}`);
	}
</script>

<main class="relative h-screen w-screen overflow-hidden" style:background-color="#CEEDDE">
	<TileMapCanvas
		bind:this={mapCanvasRef}
		scene={demoScene}
		sprites={demoSprites}
		autoPan={true}
		getFocusPosition={() => controller.focusPosition}
		unitLabels={[]}
	/>

	<div class="pointer-events-none absolute inset-0 bg-black/60"></div>

	{#if showBackControl}
		<div class="absolute top-4 left-4 z-40 sm:top-6 sm:left-6">
			<button
				onclick={handleBackControl}
				class="rounded border border-white/30 bg-black/70 px-4 py-2 font-alagard text-xs text-white transition-colors hover:bg-black/85"
			>
				{backControlLabel}
			</button>
		</div>
	{/if}

	{#if showMoneyMatchCreate}
		<MoneyMatchCreate
			wallet={walletState}
			onCreated={(id) => {
				showMoneyMatchCreate = false;
				goto(`/match/${id}`);
			}}
			onCancel={() => {
				showMoneyMatchCreate = false;
			}}
		/>
	{:else if showRankedQueue}
		<RankedQueue
			wallet={walletState}
			displayName={data.user?.user_metadata?.display_name ?? 'Player'}
			onMatchFound={(id) => {
				showRankedQueue = false;
				goto(`/match/${id}`);
			}}
			onCancel={() => {
				showRankedQueue = false;
			}}
		/>
	{:else}
		<MainMenu
			user={data.user}
			loadouts={data.loadouts}
			onPlay={handleQuickPlay}
			onCreateLobby={handleCreateLobby}
			onJoinMoneymatch={handleJoinMoneymatch}
			onRankedQueue={() => {
				showRankedQueue = true;
			}}
			onEquipLoadout={(loadout: Loadout) => {
				equippedLoadout = loadout;
			}}
			wallet={walletState}
		/>
	{/if}
</main>
