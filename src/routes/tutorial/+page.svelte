<script lang="ts">
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import GameHud from '$lib/components/GameHud.svelte';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createTutorialController } from '$lib/tutorial/tutorialController.svelte.js';
	import TutorialOverlay from '$lib/tutorial/TutorialOverlay.svelte';
	import TutorialLobby from '$lib/tutorial/TutorialLobby.svelte';
	import tutorialEvents from '$lib/tutorial/tutorialEvents.json';
	import type { EventEnvelope } from '$lib/types/protocol.js';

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
	const tutorial = createTutorialController(matchState, tutorialEvents as EventEnvelope[]);
	let mapCanvasRef = $state<{
		getUnitScreenAnchor: (unitId: string) => { x: number; y: number } | null;
	} | null>(null);

	const scene = $derived(
		matchState.map
			? buildSceneFromMapState(matchState.map, matchState.matchSeed)
			: buildSceneFromMapState(data.map, data.seed)
	);

	const isActive = $derived(tutorial.tutorialState === 'running');
	const showLobby = $derived(isActive && tutorial.currentStep?.view === 'lobby');
	const showHud = $derived(isActive && !showLobby && matchState.phase === 'running');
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

	let showIntro = $state(true);

	function beginTutorial() {
		showIntro = false;
		tutorial.start();
	}
</script>

<main class="relative h-screen w-screen overflow-hidden" style:background-color="#CEEDDE">
	<TileMapCanvas
		bind:this={mapCanvasRef}
		{scene}
		sprites={controller.sprites}
		onFrame={controller.tick}
		autoPan={tutorial.tutorialState !== 'running'}
		getFocusPosition={() => controller.focusPosition}
		unitLabels={activeUnitLabels}
		onUnitClick={(unitId) => {
			if (showHud) matchState.selectUnit(unitId);
		}}
	/>

	{#if showIntro && tutorial.tutorialState === 'idle'}
		<div class="absolute inset-0 flex items-center justify-center bg-black/70 backdrop-blur-sm">
			<div class="flex flex-col items-center gap-6 px-4">
				<h1 class="font-alagard text-4xl text-yellow-300 sm:text-5xl">TUTORIAL</h1>
				<p class="max-w-md text-center font-alagard text-sm text-white/70">
					Learn the basics of AIRENA — squad tactics, unit abilities, and how AI agents fight.
				</p>
				<p class="font-alagard text-sm text-white/50">
					Read the docs here:
					<a href="/docs" class="text-emerald-300 underline underline-offset-2 hover:text-emerald-200">/docs</a>
				</p>
				<button
					onclick={beginTutorial}
					class="rounded-lg border border-blue-400/30 bg-blue-600 px-8 py-3 font-alagard text-lg text-white shadow-lg transition-colors hover:bg-blue-500 active:bg-blue-700"
				>
					START TUTORIAL
				</button>
			</div>
		</div>
	{:else if isActive}
		{#if showLobby}
			<TutorialLobby />
		{:else if showHud}
			<GameHud
				{matchState}
				matchId="tutorial"
				playerId="tutorial"
				autoConnect={false}
				getUnitScreenAnchor={(unitId) => mapCanvasRef?.getUnitScreenAnchor(unitId) ?? null}
			/>
		{/if}
		<TutorialOverlay controller={tutorial} />
	{:else if tutorial.tutorialState === 'complete'}
		<!-- Completion screen -->
		<div class="absolute inset-0 flex items-center justify-center bg-black/70 backdrop-blur-sm">
			<div class="flex flex-col items-center gap-6 px-4">
				<h1 class="font-alagard text-4xl text-yellow-300">Tutorial Complete!</h1>
				<p class="max-w-md text-center text-sm text-white/70">
					You now know the basics of Airena. Sign up to build your squad, write custom prompts for
					each unit, and battle other players!
				</p>
				<div class="flex items-center gap-4">
					<a
						href="/login"
						class="rounded-lg border border-blue-400/30 bg-blue-600 px-8 py-3 font-alagard text-lg text-white shadow-lg transition-colors hover:bg-blue-500 active:bg-blue-700"
					>
						SIGN UP
					</a>
					<button
						onclick={() => tutorial.start()}
						class="rounded-lg border border-white/20 bg-white/5 px-6 py-3 font-alagard text-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white"
					>
						REPLAY
					</button>
				</div>
			</div>
		</div>
	{/if}
</main>
