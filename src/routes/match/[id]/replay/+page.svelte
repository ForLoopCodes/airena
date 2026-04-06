<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import GameHud from '$lib/components/GameHud.svelte';
	import ResultsOverlay from '$lib/components/ResultsOverlay.svelte';
	import {
		createMatchState,
		type DisplayEvent,
		type MatchState
	} from '$lib/game/matchState.svelte.js';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import type { EventEnvelope, TurnResolveEvent } from '$lib/types/protocol.js';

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

	let replayIdx = $state(0);
	let replayPlaying = $state(false);
	let replayDone = $state(false);
	let replaySpeed = $state(1);
	let interMoveDelayMs = $state(350);
	let fullLogEvents = $state<DisplayEvent[]>([]);
	let selectedThinking = $state<{
		sequenceId: number;
		unitId: string;
		model: string;
		thinking: string | null;
		rawResponse: string | null;
	} | null>(null);

	const matchId = $derived(data.match.id);
	const events = $derived((data.events as EventEnvelope[]) ?? []);
	const totalEvents = $derived(events.length);
	const replayIndexBySequence = $derived.by(() => {
		const indexBySequence = new Map<number, number>();
		for (let idx = 0; idx < events.length; idx++) {
			indexBySequence.set(events[idx].sequenceId, idx + 1);
		}
		return indexBySequence;
	});

	const liveScene = $derived(
		matchState.map ? buildSceneFromMapState(matchState.map, matchState.matchSeed) : null
	);
	const isPlaying = $derived(matchState.phase === 'running' || matchState.phase === 'finished');
	const activeScene = $derived(isPlaying && liveScene ? liveScene : null);
	const activeSprites = $derived(isPlaying && liveScene ? controller.sprites : []);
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

	const progressPct = $derived(totalEvents > 0 ? Math.round((replayIdx / totalEvents) * 100) : 0);
	const selectedReplaySequenceId = $derived(
		selectedThinking?.sequenceId ??
			(matchState.eventLog.length > 0
				? (matchState.eventLog[matchState.eventLog.length - 1]?.sequenceId ?? null)
				: null)
	);

	let feedTimer: ReturnType<typeof setTimeout> | null = null;

	function clearFeedTimer(): void {
		if (!feedTimer) return;
		clearTimeout(feedTimer);
		feedTimer = null;
	}

	function flushQueuedAnimations(state: MatchState): void {
		while (true) {
			const queued = state.popNextAnimation();
			if (!queued) break;
			state.completeCurrentAnimation(queued);
		}
	}

	function buildFullLogEventsFromReplay(sourceEvents: readonly EventEnvelope[]): DisplayEvent[] {
		const replayState = createMatchState();
		const collectedLogs: DisplayEvent[] = [];
		let logCount = 0;
		for (const envelope of sourceEvents) {
			replayState.processEvent(envelope);
			flushQueuedAnimations(replayState);
			const nextLogCount = replayState.eventLog.length;
			if (nextLogCount <= logCount) {
				continue;
			}
			logCount = nextLogCount;
			const newLogEvent = replayState.eventLog[nextLogCount - 1];
			if (newLogEvent) {
				collectedLogs.push(newLogEvent);
			}
		}
		return collectedLogs;
	}

	function feedNext(): void {
		const envelope = events[replayIdx];
		if (!envelope) return;
		matchState.processEvent(envelope);
		replayIdx++;
	}

	function rebuildToReplayIndex(targetReplayIdx: number): void {
		const clampedTarget = Math.max(0, Math.min(targetReplayIdx, totalEvents));

		matchState.reset();
		matchState.setPlaybackSpeed(replaySpeed);
		replayIdx = 0;
		replayDone = false;
		selectedThinking = null;

		for (let idx = 0; idx < clampedTarget; idx++) {
			const envelope = events[idx];
			if (!envelope) break;
			matchState.processEvent(envelope);
			replayIdx = idx + 1;
			flushQueuedAnimations(matchState);
		}

		controller.rebuildSprites();
		replayDone = replayIdx >= totalEvents;
	}

	function startPlayback(): void {
		if (totalEvents === 0) return;
		if (replayDone) {
			matchState.reset();
			matchState.setPlaybackSpeed(replaySpeed);
			controller.rebuildSprites();
			replayIdx = 0;
			replayDone = false;
		}
		replayPlaying = true;
		scheduleNext();
	}

	function pausePlayback(): void {
		replayPlaying = false;
		clearFeedTimer();
	}

	function scheduleNext(): void {
		clearFeedTimer();
		if (!replayPlaying) return;

		if (replayIdx >= totalEvents) {
			if (matchState.isAnimating || matchState.animationQueue.length > 0) {
				feedTimer = setTimeout(scheduleNext, 16);
				return;
			}
			replayDone = true;
			replayPlaying = false;
			return;
		}

		if (matchState.isAnimating || matchState.animationQueue.length > 0) {
			feedTimer = setTimeout(scheduleNext, 16);
			return;
		}

		const delay =
			events[replayIdx]?.payload.type === 'turnResolve'
				? Math.max(0, Math.round(interMoveDelayMs / replaySpeed))
				: 0;
		feedTimer = setTimeout(() => {
			if (!replayPlaying) return;
			feedNext();
			scheduleNext();
		}, delay);
	}

	function skipToEnd(): void {
		pausePlayback();
		rebuildToReplayIndex(totalEvents);
	}

	function setSpeed(speed: number): void {
		replaySpeed = speed;
		matchState.setPlaybackSpeed(speed);
		if (replayPlaying) {
			scheduleNext();
		}
	}

	function setInterMoveDelay(delayMs: number): void {
		interMoveDelayMs = delayMs;
		if (replayPlaying) scheduleNext();
	}

	function handleReplayEventClick(event: DisplayEvent): void {
		const replayIndex = replayIndexBySequence.get(event.sequenceId);
		if (replayIndex === undefined) return;

		const shouldResume = replayPlaying;
		pausePlayback();
		rebuildToReplayIndex(replayIndex);

		if (shouldResume && !replayDone) {
			replayPlaying = true;
			scheduleNext();
		}

		const clickedEnvelope = events[replayIndex - 1];
		if (clickedEnvelope?.payload.type === 'turnResolve') {
			const payload = clickedEnvelope.payload as TurnResolveEvent;
			selectedThinking = {
				sequenceId: clickedEnvelope.sequenceId,
				unitId: payload.unitId,
				model: payload.model,
				thinking: payload.thinkingContent ?? null,
				rawResponse: payload.rawLlmResponse ?? null
			};
		} else {
			selectedThinking = null;
		}
	}

	onMount(() => {
		fullLogEvents = buildFullLogEventsFromReplay(events);
		startPlayback();
		return () => {
			clearFeedTimer();
		};
	});
</script>

<svelte:head>
	<title>AIRENA — Replay {matchId.slice(0, 8)}</title>
</svelte:head>

{#if activeScene}
	<main class="relative h-screen w-screen overflow-hidden" style:background-color="#CEEDDE">
		<TileMapCanvas
			bind:this={mapCanvasRef}
			scene={activeScene}
			sprites={activeSprites}
			onFrame={activeOnFrame}
			autoPan={false}
			getFocusPosition={() => controller.focusPosition}
			unitLabels={activeUnitLabels}
			onUnitClick={(unitId) => matchState.selectUnit(unitId)}
		/>

		<div class="absolute top-4 left-4 z-40 flex flex-col gap-2 sm:top-6 sm:left-6">
			<div class="flex gap-2">
				<button
					onclick={() => goto('/')}
					class="rounded border border-white/30 bg-black/70 px-4 py-2 font-alagard text-xs text-white transition-colors hover:bg-black/85"
				>
					HOME
				</button>
				<a
					href="/match/{matchId}"
					class="rounded border border-white/30 bg-black/70 px-4 py-2 font-alagard text-xs text-white transition-colors hover:bg-black/85"
				>
					MATCH
				</a>
			</div>
		</div>

		{#if matchState.phase === 'finished' && !animationsPending}
			<ResultsOverlay
				{matchState}
				{matchId}
				onPlayAgain={() => {
					matchState.reset();
					controller.rebuildSprites();
					replayIdx = 0;
					replayDone = false;
					startPlayback();
				}}
			/>
		{:else}
			<GameHud
				{matchState}
				{matchId}
				playerId="replay-viewer"
				getUnitScreenAnchor={(unitId) => mapCanvasRef?.getUnitScreenAnchor(unitId) ?? null}
				autoConnect={false}
				showAllThinking={true}
				replayEventClickEnabled={true}
				{selectedReplaySequenceId}
				eventLogOverride={fullLogEvents}
				onReplayEventClick={handleReplayEventClick}
			/>
		{/if}

		{#if selectedThinking}
			<div
				class="pointer-events-auto absolute top-4 right-4 z-40 w-[24rem] max-w-[calc(100vw-2rem)] rounded-lg border border-white/20 bg-black/80 p-3 backdrop-blur-sm sm:top-6 sm:right-6"
			>
				<div class="mb-2 flex items-center justify-between">
					<div class="font-alagard text-xs text-cyan-300">THINKING SNAPSHOT</div>
					<button
						type="button"
						onclick={() => (selectedThinking = null)}
						class="font-mono text-xs text-white/50 hover:text-white"
					>
						X
					</button>
				</div>
				<div class="mb-2 font-mono text-[10px] text-white/60">
					SEQ {selectedThinking.sequenceId} · {selectedThinking.unitId} · {selectedThinking.model}
				</div>
				<div class="font-mono text-[10px] text-white/40">THINKING</div>
				<div
					class="max-h-36 overflow-y-auto rounded border border-white/10 bg-black/40 p-2 font-mono text-[10px] text-white/80"
				>
					{selectedThinking.thinking ?? 'No thinking content for this turn'}
				</div>
				<div class="mt-2 font-mono text-[10px] text-white/40">RAW RESPONSE</div>
				<div
					class="max-h-36 overflow-y-auto rounded border border-white/10 bg-black/40 p-2 font-mono text-[9px] text-white/70"
				>
					{selectedThinking.rawResponse ?? 'No raw response for this turn'}
				</div>
			</div>
		{/if}

		<div
			class="absolute right-4 bottom-36 left-4 z-30 flex justify-center sm:right-auto sm:left-1/2 sm:-translate-x-1/2"
		>
			<div
				class="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-black/75 px-4 py-2 backdrop-blur-sm"
			>
				<span class="font-alagard text-[10px] text-purple-300">REPLAY</span>

				{#if replayPlaying}
					<button
						onclick={pausePlayback}
						class="rounded border border-white/20 bg-white/10 px-3 py-1 font-alagard text-xs text-white hover:bg-white/20"
					>
						⏸
					</button>
				{:else}
					<button
						onclick={startPlayback}
						class="rounded border border-white/20 bg-white/10 px-3 py-1 font-alagard text-xs text-white hover:bg-white/20"
					>
						▶
					</button>
				{/if}

				<button
					onclick={skipToEnd}
					class="rounded border border-white/20 bg-white/10 px-3 py-1 font-alagard text-xs text-white hover:bg-white/20"
				>
					⏭
				</button>

				<div class="flex gap-1">
					{#each [0.5, 1, 2, 4] as speed}
						<button
							onclick={() => setSpeed(speed)}
							class="rounded px-2 py-0.5 font-mono text-[10px] transition-colors
								{replaySpeed === speed
								? 'bg-purple-500 text-white'
								: 'bg-white/10 text-white/60 hover:bg-white/20'}"
						>
							{speed}x
						</button>
					{/each}
				</div>

				<div class="flex gap-1">
					{#each [0, 350, 700] as delayMs}
						<button
							onclick={() => setInterMoveDelay(delayMs)}
							class="rounded px-2 py-0.5 font-mono text-[10px] transition-colors
								{interMoveDelayMs === delayMs
								? 'bg-cyan-500 text-white'
								: 'bg-white/10 text-white/60 hover:bg-white/20'}"
						>
							{delayMs}ms
						</button>
					{/each}
				</div>

				<div class="h-1.5 w-24 rounded-full bg-white/10">
					<div
						class="h-full rounded-full bg-purple-400 transition-all"
						style="width: {progressPct}%"
					></div>
				</div>
				<span class="font-mono text-[10px] text-white/50">{progressPct}%</span>
			</div>
		</div>
	</main>
{:else}
	<main class="flex min-h-screen items-center justify-center bg-gray-950 px-4">
		<div class="text-center">
			<a href="/" class="inline-block">
				<h1 class="font-alagard text-4xl text-white">AIRENA</h1>
			</a>
			<p class="mt-4 font-alagard text-sm text-white/60">Loading replay...</p>
			<div class="mx-auto mt-4 h-1 w-32 overflow-hidden rounded-full bg-white/10">
				<div class="h-full w-8 animate-pulse rounded-full bg-purple-400"></div>
			</div>
		</div>
	</main>
{/if}
