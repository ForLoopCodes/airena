<script lang="ts">
	import type { DisplayEvent, MatchState } from '$lib/game/matchState.svelte.js';
	import { createMatchConnection, type MatchConnection } from '$lib/game/matchConnection.js';
	import EventLog from './EventLog.svelte';
	import UnitInspectionPanel from './UnitInspectionPanel.svelte';

	let {
		matchState,
		matchId,
		playerId,
		getUnitScreenAnchor,
		autoConnect = true,
		showAllThinking = false,
		replayEventClickEnabled = false,
		selectedReplaySequenceId = null,
		onReplayEventClick,
		eventLogOverride
	}: {
		matchState: MatchState;
		matchId: string;
		playerId: string;
		getUnitScreenAnchor?: (unitId: string) => { x: number; y: number } | null;
		autoConnect?: boolean;
		showAllThinking?: boolean;
		replayEventClickEnabled?: boolean;
		selectedReplaySequenceId?: number | null;
		onReplayEventClick?: (event: DisplayEvent) => void;
		eventLogOverride?: DisplayEvent[];
	} = $props();

	let connection: MatchConnection | null = null;

	$effect(() => {
		if (!autoConnect) return;

		connection = createMatchConnection(
			{
				matchId,
				role: 'player',
				playerId
			},
			matchState
		);

		return () => {
			connection?.disconnect();
			connection = null;
		};
	});

	const unitsA = $derived([...matchState.units.values()].filter((u) => u.team === 'A'));
	const unitsB = $derived([...matchState.units.values()].filter((u) => u.team === 'B'));
	const recentEvents = $derived(eventLogOverride ?? matchState.eventLog.slice(-20));
	const selectedUnit = $derived(
		matchState.selectedUnitId ? (matchState.units.get(matchState.selectedUnitId) ?? null) : null
	);
	const selectedTurnInfo = $derived(
		matchState.selectedUnitId ? matchState.unitTurnData.get(matchState.selectedUnitId) : undefined
	);
	let selectedUnitAnchor = $state<{ x: number; y: number } | null>(null);
	let thinkingAnchors = $state(new Map<string, { x: number; y: number }>());

	const teamALabel = $derived(
		matchState.viewerRole === 'playerA'
			? 'TEAM A (You)'
			: matchState.viewerRole === 'playerB'
				? 'TEAM A (Opponent)'
				: 'TEAM A'
	);
	const teamBLabel = $derived(
		matchState.viewerRole === 'playerB'
			? 'TEAM B (You)'
			: matchState.viewerRole === 'playerA'
				? 'TEAM B (Opponent)'
				: 'TEAM B'
	);

	const thinkingOverlays = $derived(
		[...matchState.unitTurnData.entries()]
			.map(([unitId, turnInfo]) => {
				const unit = matchState.units.get(unitId);
				if (!unit || !turnInfo.lastThinking) return null;
				if (!showAllThinking) {
					if (matchState.viewerRole === 'spectator') return null;
					if (matchState.viewerRole === 'playerA' && unit.team !== 'A') return null;
					if (matchState.viewerRole === 'playerB' && unit.team !== 'B') return null;
				}
				return {
					unitId,
					team: unit.team,
					text:
						turnInfo.lastThinking.length > 180
							? `${turnInfo.lastThinking.slice(0, 180)}...`
							: turnInfo.lastThinking
				};
			})
			.filter((overlay): overlay is { unitId: string; team: 'A' | 'B'; text: string } => !!overlay)
	);

	$effect(() => {
		const selectedUnitId = matchState.selectedUnitId;
		if (!selectedUnitId || !getUnitScreenAnchor) {
			selectedUnitAnchor = null;
			return;
		}

		let frameId = 0;
		const updateAnchor = () => {
			selectedUnitAnchor = getUnitScreenAnchor(selectedUnitId);
			frameId = requestAnimationFrame(updateAnchor);
		};

		updateAnchor();

		return () => {
			cancelAnimationFrame(frameId);
		};
	});

	$effect(() => {
		if (!getUnitScreenAnchor || thinkingOverlays.length === 0) {
			thinkingAnchors = new Map();
			return;
		}

		let frameId = 0;
		const updateAnchors = () => {
			const next = new Map<string, { x: number; y: number }>();
			for (const overlay of thinkingOverlays) {
				const anchor = getUnitScreenAnchor(overlay.unitId);
				if (anchor) next.set(overlay.unitId, anchor);
			}
			thinkingAnchors = next;
			frameId = requestAnimationFrame(updateAnchors);
		};

		updateAnchors();

		return () => {
			cancelAnimationFrame(frameId);
		};
	});

	function hpColor(pct: number): string {
		if (pct > 0.5) return 'bg-green-400';
		if (pct > 0.25) return 'bg-yellow-400';
		return 'bg-red-400';
	}
</script>

<!-- HUD container: full screen, pointer-events pass through to canvas -->
<div class="pointer-events-none absolute inset-0 z-10">
	<!-- Top center: Round counter + Tower HP -->
	<div class="pointer-events-auto flex justify-center pt-3" data-tutorial-region="tower-bars">
		<div class="flex items-center gap-4 rounded-lg bg-black/60 px-4 py-2 backdrop-blur-sm">
			<div class="flex items-center gap-2">
				<span class="font-alagard text-xs text-blue-300">A</span>
				<div class="h-2 w-24 rounded-full bg-white/10">
					<div
						class="h-full rounded-full bg-blue-400 transition-all"
						style="width: {matchState.towerA.hp}%"
					></div>
				</div>
				<span class="font-mono text-xs text-blue-300">{matchState.towerA.hp}</span>
			</div>
			<div class="font-alagard text-sm text-yellow-300">
				Round {matchState.currentRound}/{matchState.maxRounds}
			</div>
			<div class="flex items-center gap-2">
				<span class="font-mono text-xs text-red-300">{matchState.towerB.hp}</span>
				<div class="h-2 w-24 rounded-full bg-white/10">
					<div
						class="h-full rounded-full bg-red-400 transition-all"
						style="width: {matchState.towerB.hp}%"
					></div>
				</div>
				<span class="font-alagard text-xs text-red-300">B</span>
			</div>
		</div>
	</div>

	<!-- Left sidebar: Team A units -->
	<div class="pointer-events-auto absolute top-16 left-2 w-36" data-tutorial-region="team-a">
		<div class="rounded-lg bg-black/60 p-2 backdrop-blur-sm">
			<div class="mb-1 font-alagard text-xs text-blue-300">{teamALabel}</div>
			{#each unitsA as unit (unit.id)}
				{@const pct = unit.hp / unit.maxHp}
				<button
					class="mb-1 flex w-full items-center gap-1 rounded px-0.5 text-left transition-colors hover:bg-white/10 {matchState.selectedUnitId ===
					unit.id
						? 'bg-blue-500/20'
						: ''}"
					class:opacity-40={!unit.alive}
					onclick={() =>
						matchState.selectUnit(matchState.selectedUnitId === unit.id ? null : unit.id)}
				>
					<span class="w-12 truncate font-mono text-[10px] text-white/80">
						{unit.name}
					</span>
					<div class="h-1.5 w-14 rounded-full bg-white/10">
						<div
							class="h-full rounded-full transition-all {hpColor(pct)}"
							style="width: {pct * 100}%"
						></div>
					</div>
				</button>
			{/each}
		</div>
	</div>

	<!-- Right sidebar: Team B units -->
	<div class="pointer-events-auto absolute top-16 right-2 w-36" data-tutorial-region="team-b">
		<div class="rounded-lg bg-black/60 p-2 backdrop-blur-sm">
			<div class="mb-1 font-alagard text-xs text-red-300">{teamBLabel}</div>
			{#each unitsB as unit (unit.id)}
				{@const pct = unit.hp / unit.maxHp}
				<button
					class="mb-1 flex w-full items-center gap-1 rounded px-0.5 text-left transition-colors hover:bg-white/10 {matchState.selectedUnitId ===
					unit.id
						? 'bg-red-500/20'
						: ''}"
					class:opacity-40={!unit.alive}
					onclick={() =>
						matchState.selectUnit(matchState.selectedUnitId === unit.id ? null : unit.id)}
				>
					<span class="w-12 truncate font-mono text-[10px] text-white/80">
						{unit.name}
					</span>
					<div class="h-1.5 w-14 rounded-full bg-white/10">
						<div
							class="h-full rounded-full transition-all {hpColor(pct)}"
							style="width: {pct * 100}%"
						></div>
					</div>
				</button>
			{/each}
		</div>
	</div>

	<!-- Unit Inspection Panel -->
	{#if selectedUnit}
		<div data-tutorial-region="inspection">
			<UnitInspectionPanel
				unit={selectedUnit}
				turnInfo={selectedTurnInfo}
				cooldown={selectedUnit.cooldownRemaining}
				viewerRole={matchState.viewerRole}
				anchor={selectedUnitAnchor}
				onclose={() => matchState.selectUnit(null)}
			/>
		</div>
	{/if}

	{#each thinkingOverlays as overlay (overlay.unitId)}
		{@const anchor = thinkingAnchors.get(overlay.unitId)}
		{#if anchor}
			<div
				class="pointer-events-none absolute max-w-56 -translate-x-1/2 rounded-md border bg-black/80 px-2 py-1 font-mono text-[10px] leading-tight text-white/90 shadow-lg {overlay.team ===
				'A'
					? 'border-blue-400/60'
					: 'border-red-400/60'}"
				style:left={`${anchor.x}px`}
				style:top={`${Math.max(8, anchor.y - 72)}px`}
			>
				{overlay.text}
			</div>
		{/if}
	{/each}

	<!-- Bottom panel: Event log -->
	<div
		class="pointer-events-auto absolute right-0 bottom-0 left-0 h-32"
		data-tutorial-region="event-log"
	>
		<div class="mx-auto h-full max-w-2xl rounded-t-lg bg-black/60 backdrop-blur-sm">
			<EventLog
				events={recentEvents}
				clickable={replayEventClickEnabled}
				selectedSequenceId={selectedReplaySequenceId}
				onEventClick={onReplayEventClick}
			/>
		</div>
	</div>
</div>
