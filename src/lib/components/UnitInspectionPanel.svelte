<script lang="ts">
	import type { ClientUnit } from '$lib/types/game.js';
	import type { UnitTurnInfo, ViewerRole } from '$lib/game/matchState.svelte.js';
	let {
		unit,
		turnInfo,
		cooldown = 0,
		viewerRole,
		anchor = null,
		onclose
	}: {
		unit: ClientUnit;
		turnInfo: UnitTurnInfo | undefined;
		cooldown: number;
		viewerRole: ViewerRole;
		anchor?: { x: number; y: number } | null;
		onclose: () => void;
	} = $props();

	let showRaw = $state(false);
	let panelEl: HTMLDivElement | undefined = $state(undefined);
	let panelStyle = $state('top: 4rem; left: 50%; transform: translateX(-50%);');

	const teamColor = $derived(unit.team === 'A' ? 'text-blue-300' : 'text-red-300');
	const teamBorder = $derived(unit.team === 'A' ? 'border-blue-500/30' : 'border-red-500/30');

	const canSeeRaw = $derived(
		viewerRole === 'spectator' ||
			(viewerRole === 'playerA' && unit.team === 'A') ||
			(viewerRole === 'playerB' && unit.team === 'B')
	);

	const hpPct = $derived(unit.hp / unit.maxHp);
	const hpBarColor = $derived(
		hpPct > 0.5 ? 'bg-green-400' : hpPct > 0.25 ? 'bg-yellow-400' : 'bg-red-400'
	);

	function clamp(value: number, min: number, max: number): number {
		return Math.max(min, Math.min(max, value));
	}

	function updatePanelStyle() {
		if (typeof window === 'undefined') {
			panelStyle = 'top: 4rem; left: 50%; transform: translateX(-50%);';
			return;
		}

		if (!anchor) {
			panelStyle = 'top: 4rem; left: 50%; transform: translateX(-50%);';
			return;
		}

		const margin = 10;
		const panelWidth = panelEl?.offsetWidth ?? 288;
		const panelHeight = panelEl?.offsetHeight ?? 240;

		let left = anchor.x - panelWidth / 2;
		let top = anchor.y - panelHeight - 18;

		if (top < margin) {
			top = anchor.y + 18;
		}

		left = clamp(left, margin, window.innerWidth - panelWidth - margin);
		top = clamp(top, margin, window.innerHeight - panelHeight - margin);
		panelStyle = `left: ${left}px; top: ${top}px; transform: none;`;
	}

	$effect(() => {
		updatePanelStyle();
	});

	$effect(() => {
		if (typeof window === 'undefined') return;

		const handleResize = () => {
			updatePanelStyle();
		};

		window.addEventListener('resize', handleResize);
		return () => {
			window.removeEventListener('resize', handleResize);
		};
	});
</script>

<div
	bind:this={panelEl}
	class="pointer-events-auto absolute z-20 w-72 rounded-lg border {teamBorder} bg-black/85 p-3 backdrop-blur-sm"
	style={panelStyle}
>
	<!-- Header -->
	<div class="mb-2 flex items-center justify-between">
		<div>
			<span class="font-alagard text-sm {teamColor}">{unit.name}</span>
			<span class="ml-1 font-mono text-[10px] text-white/40">{unit.unitClass}</span>
		</div>
		<button onclick={onclose} class="text-white/40 hover:text-white">
			<span class="font-mono text-xs">X</span>
		</button>
	</div>

	<!-- HP Bar -->
	<div class="mb-2 flex items-center gap-2">
		<span class="font-mono text-[10px] text-white/60">HP</span>
		<div class="h-2 flex-1 rounded-full bg-white/10">
			<div
				class="h-full rounded-full transition-all {hpBarColor}"
				style="width: {hpPct * 100}%"
			></div>
		</div>
		<span class="font-mono text-[10px] text-white/60">{unit.hp}/{unit.maxHp}</span>
	</div>

	<!-- Cooldown -->
	{#if cooldown > 0}
		<div class="mb-2 font-mono text-[10px] text-yellow-300/80">
			Ability cooldown: {cooldown} round{cooldown > 1 ? 's' : ''}
		</div>
	{/if}

	<!-- Status -->
	{#if !unit.alive}
		<div class="mb-2 font-mono text-[10px] text-red-400">DEAD</div>
	{/if}

	{#if turnInfo}
		<!-- Last Action -->
		<div class="mb-2">
			<div class="font-mono text-[10px] text-white/40">LAST ACTION</div>
			<div class="font-mono text-xs text-white/80">
				{turnInfo.lastAction}
				{#if turnInfo.wasInvalid}
					<span class="ml-1 text-red-400">(INVALID)</span>
				{/if}
			</div>
		</div>

		<!-- Thinking -->
		{#if turnInfo.lastThinking && canSeeRaw}
			<div class="mb-2">
				<div class="font-mono text-[10px] text-white/40">THINKING</div>
				<div class="max-h-24 overflow-y-auto font-mono text-[10px] text-white/50 italic">
					{turnInfo.lastThinking}
				</div>
			</div>
		{/if}

		<!-- Model + Response Time + Tokens -->
		<div
			class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[10px] text-white/40"
		>
			<span>{turnInfo.model}</span>
			<span>{turnInfo.responseTimeMs}ms</span>
			{#if turnInfo.tokensUsed}
				<span
					>{turnInfo.tokensUsed} tok{#if turnInfo.reasoningTokens}
						({turnInfo.reasoningTokens} reasoning){/if}</span
				>
			{/if}
		</div>

		<!-- Raw LLM Response (collapsible) -->
		{#if canSeeRaw && turnInfo.lastRawResponse}
			<div>
				<button
					onclick={() => (showRaw = !showRaw)}
					class="font-mono text-[10px] text-white/30 hover:text-white/60"
				>
					{showRaw ? 'Hide' : 'Show'} raw response
				</button>
				{#if showRaw}
					<div
						class="mt-1 max-h-32 overflow-y-auto rounded border border-white/10 bg-black/40 p-1.5 font-mono text-[9px] text-white/40"
					>
						{turnInfo.lastRawResponse}
					</div>
				{/if}
			</div>
		{/if}
	{:else}
		<div class="font-mono text-[10px] text-white/30">No turn data yet</div>
	{/if}
</div>
