<script lang="ts">
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import GameHud from '$lib/components/GameHud.svelte';
	import ResultsOverlay from '$lib/components/ResultsOverlay.svelte';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import type { EventEnvelope, ServerEventType } from '$lib/types/protocol.js';

	type CanvasUnitLabel = {
		unitId: string;
		name: string;
		hp: number;
		maxHp: number;
		team: 'A' | 'B';
	};

	let { data } = $props();

	const matchState = createMatchState();
	const controller = createAnimationController(matchState);
	let mapCanvasRef = $state<{
		getUnitScreenAnchor: (unitId: string) => { x: number; y: number } | null;
	} | null>(null);
	let eventSource: EventSource | null = $state(null);
	let started = $state(false);
	const scene = $derived(
		matchState.map
			? buildSceneFromMapState(matchState.map, matchState.matchSeed)
			: buildSceneFromMapState(data.map, data.seed)
	);

	const animationsPending = $derived(
		matchState.animationQueue.length > 0 || matchState.isAnimating
	);
	// Keep "running" UI (HUD) visible while animations still playing after matchEnd
	const isRunning = $derived(
		matchState.phase === 'running' || (matchState.phase === 'finished' && animationsPending)
	);
	const isFinished = $derived(matchState.phase === 'finished' && !animationsPending);
	const activeUnitLabels = $derived<CanvasUnitLabel[]>(
		[...matchState.units.values()]
			.filter((unit) => unit.alive)
			.map((unit) => ({
				unitId: unit.id,
				name: unit.name,
				hp: unit.hp,
				maxHp: unit.maxHp,
				team: unit.team
			}))
	);

	function startTestMatch() {
		matchState.reset();
		controller.rebuildSprites();
		started = true;

		if (eventSource) {
			eventSource.close();
		}

		eventSource = new EventSource('/test-match/stream');

		const eventTypes: ServerEventType[] = [
			'matchInit',
			'roundStart',
			'turnStart',
			'turnResolve',
			'unitDeath',
			'towerDamage',
			'visibilityUpdate',
			'cooldownUpdate',
			'roundEnd',
			'matchEnd',
			'promptReveal',
			'stateSnapshot',
			'heartbeat'
		];

		for (const eventType of eventTypes) {
			eventSource.addEventListener(eventType, (event: MessageEvent) => {
				try {
					const envelope: EventEnvelope = JSON.parse(event.data);
					matchState.processEvent(envelope);
				} catch (err) {
					console.error(`Error processing ${eventType}:`, err);
				}
			});
		}

		eventSource.onerror = () => {
			eventSource?.close();
			eventSource = null;
		};
	}

	function restart() {
		startTestMatch();
	}

	$effect(() => {
		return () => {
			eventSource?.close();
			eventSource = null;
		};
	});
</script>

<main class="relative h-screen w-screen overflow-hidden" style:background-color="#CEEDDE">
	<TileMapCanvas
		bind:this={mapCanvasRef}
		{scene}
		sprites={controller.sprites}
		onFrame={controller.tick}
		autoPan={!started || isFinished}
		getFocusPosition={() => controller.focusPosition}
		unitLabels={activeUnitLabels}
		onUnitClick={(unitId) => {
			if (isRunning) matchState.selectUnit(unitId);
		}}
	/>

	{#if !started}
		<div class="absolute inset-0 flex items-center justify-center bg-black/60">
			<div class="flex flex-col items-center gap-4">
				<h1 class="font-alagard text-3xl text-yellow-300">TEST MODE</h1>
				<p class="text-sm text-white/60">No tokens consumed</p>
				<button
					onclick={startTestMatch}
					class="rounded-lg border border-yellow-400/30 bg-yellow-600 px-8 py-3 font-alagard text-lg text-white shadow-lg transition-colors hover:bg-yellow-500 active:bg-yellow-700"
				>
					START TEST MATCH
				</button>
			</div>
		</div>
	{:else if isRunning}
		<GameHud
			{matchState}
			matchId="test"
			playerId="test"
			autoConnect={false}
			getUnitScreenAnchor={(unitId) => mapCanvasRef?.getUnitScreenAnchor(unitId) ?? null}
		/>
		<div class="pointer-events-none absolute right-0 bottom-36 left-0 z-20 text-center">
			<span class="rounded bg-yellow-600/80 px-3 py-1 font-mono text-xs text-white">
				TEST MODE — no tokens consumed
			</span>
		</div>
	{:else if isFinished}
		<ResultsOverlay {matchState} matchId="test" onPlayAgain={restart} />
	{/if}
</main>
