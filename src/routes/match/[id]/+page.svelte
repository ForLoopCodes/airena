<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount, onDestroy } from 'svelte';
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import LobbyOverlay from '$lib/components/LobbyOverlay.svelte';
	import GameHud from '$lib/components/GameHud.svelte';
	import ResultsOverlay from '$lib/components/ResultsOverlay.svelte';
	import { createAppState } from '$lib/game/appState.svelte.js';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { createWalletState } from '$lib/game/walletState.svelte.js';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import type { PlacedSprite } from '$lib/game/types';
	import type { PlayerSlot } from '$lib/game/appState.svelte.js';
	import type { Loadout } from '$lib/types/loadout.js';

	type CanvasUnitLabel = {
		unitId: string;
		name: string;
		hp: number;
		maxHp: number;
		team: 'A' | 'B';
	};

	let { data } = $props();

	const appState = createAppState();
	let equippedLoadout = $state<Loadout | null>(null);
	const matchState = createMatchState();
	const controller = createAnimationController(matchState);
	const walletState = createWalletState();
	let mapCanvasRef = $state<{
		getUnitScreenAnchor: (unitId: string) => { x: number; y: number } | null;
	} | null>(null);

	let joining = $state(false);
	let joinError = $state<string | null>(null);
	let forfeiting = $state(false);
	let forfeitError = $state<string | null>(null);
	let viewerCount = $state(0);
	let sessionId = $state<string | null>(null);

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

	const liveScene = $derived(
		matchState.map ? buildSceneFromMapState(matchState.map, matchState.matchSeed) : null
	);

	const isPlaying = $derived(appState.screen === 'playing' || appState.screen === 'results');
	const activeScene = $derived(isPlaying && liveScene ? liveScene : demoScene);
	const activeSprites = $derived(isPlaying && liveScene ? controller.sprites : demoSprites);
	const activeOnFrame = $derived(isPlaying && liveScene ? controller.tick : undefined);
	const activeUnitLabels = $derived<CanvasUnitLabel[]>(
		isPlaying && liveScene
			? [...matchState.units.values()]
					.filter((unit) => unit.alive)
					.map((unit) => ({
						unitId: unit.id,
						name: unit.name,
						hp: unit.hp,
						maxHp: unit.maxHp,
						team: unit.team
					}))
			: []
	);

	const animationsPending = $derived(
		matchState.animationQueue.length > 0 || matchState.isAnimating
	);

	$effect(() => {
		if (typeof window === 'undefined') return;
		window.dispatchEvent(
			new CustomEvent('airena:game-state', {
				detail: { inGame: appState.screen === 'playing' }
			})
		);
	});

	onDestroy(() => {
		if (typeof window === 'undefined') return;
		window.dispatchEvent(new CustomEvent('airena:game-state', { detail: { inGame: false } }));
	});

	$effect(() => {
		if (appState.screen === 'playing' && matchState.isMatchOver && !animationsPending) {
			appState.goToResults();
		}
	});

	$effect(() => {
		if (data.isParticipant && data.playerSlot && data.user) {
			if (appState.screen === 'menu') {
				appState.goToLobby(data.matchInfo.matchId, data.playerSlot as PlayerSlot, data.user.id);
			}
		}
	});

	function handlePlayAgain() {
		matchState.reset();
		controller.rebuildSprites();
		goto('/');
	}

	async function goHome() {
		if (appState.screen === 'lobby' && data.isParticipant && appState.matchId) {
			try {
				await fetch(`/api/match/${data.matchInfo.matchId}/leave`, { method: 'POST' });
			} catch {
				// Best effort -- grace timer will handle it
			}
		}
		matchState.reset();
		controller.rebuildSprites();
		appState.goToMenu();
		goto('/');
	}

	async function handleForfeit() {
		if (!data.isParticipant || appState.screen !== 'playing' || forfeiting) return;
		forfeiting = true;
		forfeitError = null;
		try {
			const res = await fetch(`/api/match/${data.matchInfo.matchId}/forfeit`, { method: 'POST' });
			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to forfeit match');
			}
		} catch (err) {
			forfeitError = err instanceof Error ? err.message : 'Failed to forfeit match';
			forfeiting = false;
		}
	}

	onMount(() => {
		function handleBeforeUnload() {
			if (appState.screen === 'lobby' && data.isParticipant && appState.matchId) {
				const body = JSON.stringify({ playerId: data.user?.id });
				navigator.sendBeacon(
					`/api/match/${data.matchInfo.matchId}/leave`,
					new Blob([body], { type: 'application/json' })
				);
			}
		}

		window.addEventListener('beforeunload', handleBeforeUnload);

		(async () => {
			try {
				const res = await fetch(`/api/match/${data.matchInfo.matchId}/viewers?action=join`, {
					method: 'POST'
				});
				if (res.ok) {
					const { sessionId: sid, viewerCount: count } = await res.json();
					sessionId = sid;
					viewerCount = count;
				}
			} catch (err) {
				console.error('Failed to register viewer:', err);
			}
		})();

		const interval = setInterval(async () => {
			try {
				const res = await fetch(`/api/match/${data.matchInfo.matchId}/viewers?action=count`, {
					method: 'POST'
				});
				if (res.ok) {
					const { viewerCount: count } = await res.json();
					viewerCount = count;
				}
			} catch (err) {
				console.error('Failed to update viewer count:', err);
			}
		}, 5000);

		return () => {
			window.removeEventListener('beforeunload', handleBeforeUnload);
			clearInterval(interval);
			if (sessionId) {
				fetch(`/api/match/${data.matchInfo.matchId}/viewers?action=leave`, {
					method: 'POST'
				}).catch(console.error);
			}
		};
	});

	async function handleJoin() {
		if (!data.user) return;
		joining = true;
		joinError = null;

		const displayName = data.user.email?.split('@')[0] ?? 'Player';

		try {
			const res = await fetch(`/api/match/${data.matchInfo.matchId}/join`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ displayName })
			});

			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to join match');
			}

			appState.goToLobby(data.matchInfo.matchId, 'B', data.user.id);
		} catch (err) {
			joinError = err instanceof Error ? err.message : 'Failed to join';
			joining = false;
		}
	}

	function handleSpectate() {
		appState.goToSpectating(data.matchInfo.matchId, data.user?.id ?? 'spectator');
	}

	const phaseBadge = $derived(
		data.matchInfo.phase === 'lobby'
			? { label: 'LOBBY', color: 'text-yellow-300 border-yellow-500/30 bg-yellow-500/10' }
			: data.matchInfo.phase === 'running'
				? { label: 'IN PROGRESS', color: 'text-green-300 border-green-500/30 bg-green-500/10' }
				: { label: 'FINISHED', color: 'text-gray-400 border-gray-500/30 bg-gray-500/10' }
	);

	const showGameUI = $derived(
		data.isParticipant ||
			appState.screen === 'lobby' ||
			appState.screen === 'playing' ||
			appState.screen === 'results'
	);
</script>

<svelte:head>
	<title>AIRENA — Match {data.matchInfo.matchId.slice(0, 8)}</title>
</svelte:head>

{#if showGameUI}
	<main class="relative h-screen w-screen overflow-hidden" style:background-color="#CEEDDE">
		<TileMapCanvas
			bind:this={mapCanvasRef}
			scene={activeScene}
			sprites={activeSprites}
			onFrame={activeOnFrame}
			autoPan={!isPlaying}
			getFocusPosition={() => controller.focusPosition}
			unitLabels={activeUnitLabels}
			onUnitClick={(unitId) => {
				if (isPlaying) matchState.selectUnit(unitId);
			}}
		/>

		{#if appState.screen !== 'playing'}
			<div class="pointer-events-none absolute inset-0 bg-black/60"></div>
		{/if}

		<div class="absolute top-4 left-4 z-40 flex flex-col gap-2 sm:top-6 sm:left-6">
			<div class="flex gap-2">
				<button
					onclick={goHome}
					class="rounded border border-white/30 bg-black/70 px-4 py-2 font-alagard text-xs text-white transition-colors hover:bg-black/85"
				>
					HOME
				</button>
				{#if data.isParticipant && appState.screen === 'playing'}
					<button
						onclick={handleForfeit}
						disabled={forfeiting}
						class="rounded border border-red-400/50 bg-red-700/80 px-4 py-2 font-alagard text-xs text-white transition-colors hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60"
					>
						{forfeiting ? 'FORFEITING...' : 'FORFEIT'}
					</button>
				{/if}
			</div>
			{#if forfeitError}
				<div
					class="rounded border border-red-400/50 bg-black/75 px-3 py-1 font-alagard text-[10px] text-red-300"
				>
					{forfeitError}
				</div>
			{/if}
		</div>

		{#if appState.screen === 'lobby'}
			<LobbyOverlay {appState} {equippedLoadout} wallet={walletState} />
		{:else if appState.screen === 'playing'}
			{#if appState.matchId && appState.playerId}
				<GameHud
					{matchState}
					matchId={appState.matchId}
					playerId={appState.playerId}
					getUnitScreenAnchor={(unitId) => mapCanvasRef?.getUnitScreenAnchor(unitId) ?? null}
				/>
			{/if}
		{:else if appState.screen === 'results'}
			<ResultsOverlay {matchState} matchId={data.matchInfo.matchId} onPlayAgain={handlePlayAgain} />
		{/if}
	</main>
{:else}
	<main class="flex min-h-screen items-center justify-center bg-gray-950 px-4">
		<div class="w-full max-w-sm space-y-6">
			<div class="text-center">
				<a href="/" class="inline-block">
					<h1 class="font-alagard text-4xl text-white">AIRENA</h1>
				</a>
			</div>

			<div class="rounded-xl border border-white/10 bg-black/80 p-6 backdrop-blur-sm">
				<div class="mb-4 flex items-center justify-between">
					<span
						class="inline-block rounded border px-2 py-0.5 font-alagard text-xs {phaseBadge.color}"
					>
						{phaseBadge.label}
					</span>
					{#if viewerCount > 2}
						<span class="font-alagard text-xs text-white/60">
							{viewerCount} watching
						</span>
					{/if}
				</div>

				<div class="mb-4 space-y-2 text-center">
					<p class="font-mono text-xs text-white/40">#{data.matchInfo.matchId}</p>
					<p class="font-alagard text-sm text-white/70">
						Hosted by <span class="text-white">{data.matchInfo.hostName}</span>
					</p>
				</div>

				<div class="space-y-3 text-center">
					{#if data.matchInfo.phase === 'finished'}
						<a
							href="/match/{data.matchInfo.matchId}/replay"
							class="block w-full rounded-lg border border-purple-400/30 bg-purple-600 px-8 py-3 font-alagard text-sm text-white shadow-lg transition-colors hover:bg-purple-500"
						>
							WATCH REPLAY
						</a>
					{:else if data.canJoin && data.user}
						<button
							onclick={handleJoin}
							disabled={joining}
							class="w-full rounded-lg border border-blue-400/30 bg-blue-600 px-8 py-3 font-alagard text-sm text-white shadow-lg transition-colors hover:bg-blue-500 active:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
						>
							{joining ? 'JOINING...' : 'JOIN MATCH'}
						</button>
						{#if joinError}
							<p class="font-alagard text-xs text-red-400">{joinError}</p>
						{/if}
					{:else if data.canJoin && !data.user}
						<a
							href="/login?redirect=/match/{data.matchInfo.matchId}"
							class="inline-block w-full rounded-lg border border-blue-400/30 bg-blue-600 px-8 py-3 font-alagard text-sm text-white shadow-lg transition-colors hover:bg-blue-500"
						>
							SIGN IN TO JOIN
						</a>
					{:else if data.canSpectate}
						<button
							onclick={handleSpectate}
							class="w-full rounded-lg border border-purple-400/30 bg-purple-600 px-8 py-3 font-alagard text-sm text-white shadow-lg transition-colors hover:bg-purple-500 active:bg-purple-700"
						>
							SPECTATE
						</button>
					{/if}
				</div>
			</div>

			<p class="text-center">
				<a href="/" class="font-alagard text-xs text-white/40 hover:text-white/60">Back to menu</a>
			</p>
		</div>
	</main>
{/if}
