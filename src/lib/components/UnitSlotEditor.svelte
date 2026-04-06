<script lang="ts">
	import type { UnitClass } from '$lib/types/game.js';
	import { BASE_STATS } from '$lib/types/game.js';
	import { getDefaultPrompt, getDefaultName } from '$lib/utils/defaultPrompts.js';

	const UNIT_CLASSES: UnitClass[] = ['warrior', 'lancer', 'archer', 'monk', 'scout'];
	const MIN_TOKENS = 512;
	const MAX_TOKENS = 2048;

	let {
		index,
		unitClass = $bindable<UnitClass>('warrior'),
		name = $bindable(''),
		prompt = $bindable(''),
		maxTokens = $bindable(512)
	}: {
		index: number;
		unitClass: UnitClass;
		name: string;
		prompt: string;
		maxTokens: number;
	} = $props();

	let expanded = $state(false);
	const stats = $derived(BASE_STATS[unitClass]);

	function handleClassChange(newClass: UnitClass) {
		unitClass = newClass;
		name = getDefaultName(newClass, index);
		prompt = getDefaultPrompt(newClass);
	}

	function resetPrompt() {
		prompt = getDefaultPrompt(unitClass);
	}

	function clampTokens(val: number): number {
		return Math.max(MIN_TOKENS, Math.min(MAX_TOKENS, Math.round(val)));
	}
</script>

<div class="rounded-lg border border-white/10 bg-white/5 p-2">
	<!-- Compact header row -->
	<div class="flex items-center gap-2">
		<span class="font-mono text-[10px] text-white/30">#{index + 1}</span>
		<select
			value={unitClass}
			onchange={(e) => handleClassChange(e.currentTarget.value as UnitClass)}
			class="rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white focus:border-blue-400 focus:outline-none"
		>
			{#each UNIT_CLASSES as cls (cls)}
				<option value={cls}>{cls}</option>
			{/each}
		</select>
		<input
			type="text"
			bind:value={name}
			class="w-20 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
			placeholder="Name"
		/>
		<!-- Compact stats -->
		<div class="flex gap-1.5 font-mono text-[9px] text-white/40">
			<span title="HP">{stats.hp}hp</span>
			<span title="Damage">{stats.damage}dmg</span>
			<span title="Range">{stats.attackRange}rng</span>
			<span title="Speed">{stats.moveSpeed}spd</span>
		</div>
		<button
			onclick={() => (expanded = !expanded)}
			class="ml-auto font-mono text-[10px] text-white/30 hover:text-white/60"
		>
			{expanded ? 'v' : '>'}
		</button>
	</div>

	<!-- Expanded prompt editor -->
	{#if expanded}
		<div class="mt-2">
			<div class="mb-1 flex items-center justify-between">
				<span class="font-mono text-[10px] text-white/40">PROMPT ({prompt.length}/3000)</span>
				<button
					onclick={resetPrompt}
					class="font-mono text-[10px] text-white/30 hover:text-white/60"
				>
					Reset Default
				</button>
			</div>
			<textarea
				bind:value={prompt}
				maxlength={3000}
				rows={5}
				class="w-full resize-none rounded border border-white/20 bg-black/60 px-2 py-1.5 font-mono text-[11px] leading-tight text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
			></textarea>

			<!-- Max tokens slider -->
			<div class="mt-2 flex items-center gap-2">
				<span class="font-mono text-[10px] text-white/40">MAX TOKENS</span>
				<input
					type="range"
					min={MIN_TOKENS}
					max={MAX_TOKENS}
					step={64}
					value={maxTokens}
					oninput={(e) => (maxTokens = clampTokens(Number(e.currentTarget.value)))}
					class="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-blue-400"
				/>
				<input
					type="number"
					min={MIN_TOKENS}
					max={MAX_TOKENS}
					value={maxTokens}
					onchange={(e) => (maxTokens = clampTokens(Number(e.currentTarget.value)))}
					class="w-16 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 text-center font-mono text-[10px] text-white focus:border-blue-400 focus:outline-none"
				/>
			</div>
		</div>
	{/if}
</div>
