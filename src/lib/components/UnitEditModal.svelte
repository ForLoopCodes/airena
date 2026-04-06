<script lang="ts">
	import { untrack } from 'svelte';
	import type { UnitClass } from '$lib/types/game.js';
	import { BASE_STATS } from '$lib/types/game.js';
	import { getDefaultPrompt, getDefaultName } from '$lib/utils/defaultPrompts.js';
	import type { SquadUnit } from './SquadBuilder.svelte';

	import warriorIcon from '$lib/assets/Unit Icons/Warrior.png';
	import lancerIcon from '$lib/assets/Unit Icons/Lancer.png';
	import archerIcon from '$lib/assets/Unit Icons/Archer.png';
	import monkIcon from '$lib/assets/Unit Icons/Monk.png';
	import scoutIcon from '$lib/assets/Unit Icons/Scout.png';

	const UNIT_CLASSES: UnitClass[] = ['warrior', 'lancer', 'archer', 'monk', 'scout'];
	const UNIT_ICON_MAP: Record<UnitClass, string> = {
		warrior: warriorIcon,
		lancer: lancerIcon,
		archer: archerIcon,
		monk: monkIcon,
		scout: scoutIcon
	};
	const MIN_TOKENS = 512;
	const MAX_TOKENS = 2048;

	let {
		unit,
		slotIndex,
		onConfirm,
		onCancel
	}: {
		unit: SquadUnit;
		slotIndex: number;
		onConfirm: (updated: SquadUnit) => void;
		onCancel: () => void;
	} = $props();

	let editName = $state(untrack(() => unit.name));
	let classIndex = $state(untrack(() => UNIT_CLASSES.indexOf(unit.unitClass)));
	let editPrompt = $state(untrack(() => unit.prompt));
	let editMaxTokens = $state(untrack(() => unit.maxTokens));

	const editClass = $derived(UNIT_CLASSES[classIndex]);
	const stats = $derived(BASE_STATS[editClass]);

	function selectClass(idx: number) {
		classIndex = idx;
		editName = getDefaultName(UNIT_CLASSES[idx], slotIndex);
		editPrompt = getDefaultPrompt(UNIT_CLASSES[idx]);
	}

	function resetPrompt() {
		editPrompt = getDefaultPrompt(editClass);
	}

	function clampTokens(val: number): number {
		return Math.max(MIN_TOKENS, Math.min(MAX_TOKENS, Math.round(val)));
	}

	function handleConfirm() {
		onConfirm({
			unitClass: editClass,
			name: editName,
			prompt: editPrompt,
			maxTokens: editMaxTokens
		});
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
	onclick={onCancel}
	onkeydown={(e) => {
		if (e.key === 'Escape') onCancel();
	}}
>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="w-full max-w-sm rounded-xl border border-white/10 bg-gray-900 p-5"
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => e.stopPropagation()}
	>
		<div class="mb-3">
			<label for="unitName" class="mb-1 block font-alagard text-xs text-white/60">NAME</label>
			<input
				id="unitName"
				type="text"
				bind:value={editName}
				maxlength={30}
				class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
				placeholder="Unit name"
			/>
		</div>

		<div class="mb-3 flex flex-col items-center gap-2">
			<div class="flex justify-center gap-1.5">
				{#each UNIT_CLASSES as cls, i (cls)}
					<button
						onclick={() => selectClass(i)}
						class="rounded-lg border-2 p-1.5 transition-all {i === classIndex
							? 'border-blue-400 bg-blue-400/10 opacity-100'
							: 'border-white/10 opacity-40 hover:opacity-70'}"
					>
						<img
							src={UNIT_ICON_MAP[cls]}
							alt={cls}
							class="h-12 w-12"
							style="image-rendering: pixelated;"
						/>
					</button>
				{/each}
			</div>
			<span class="font-alagard text-sm capitalize text-white">{editClass}</span>
			<div class="flex gap-2 font-mono text-[9px] text-white/40">
				<span>{stats.hp}hp</span>
				<span>{stats.damage}dmg</span>
				<span>{stats.attackRange}rng</span>
				<span>{stats.moveSpeed}spd</span>
			</div>
		</div>

		<div class="mb-3">
			<div class="mb-1 flex items-center justify-between">
				<label for="unitPrompt" class="font-alagard text-xs text-white/60"
					>PROMPT ({editPrompt.length}/3000)</label
				>
				<button
					onclick={resetPrompt}
					class="font-mono text-[10px] text-white/30 hover:text-white/60"
				>
					Reset Default
				</button>
			</div>
			<textarea
				id="unitPrompt"
				bind:value={editPrompt}
				maxlength={3000}
				rows={5}
				class="w-full resize-none rounded border border-white/20 bg-black/60 px-2 py-1.5 font-mono text-[11px] leading-tight text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
			></textarea>
		</div>

		<div class="mb-4 flex items-center gap-2">
			<span class="font-mono text-[10px] text-white/40">MAX TOKENS</span>
			<input
				type="range"
				min={MIN_TOKENS}
				max={MAX_TOKENS}
				step={64}
				value={editMaxTokens}
				oninput={(e) => (editMaxTokens = clampTokens(Number(e.currentTarget.value)))}
				class="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-blue-400"
			/>
			<span class="w-10 text-center font-mono text-[10px] text-white">{editMaxTokens}</span>
		</div>

		<div class="flex justify-end gap-2">
			<button
				onclick={onCancel}
				class="rounded border border-white/20 px-4 py-2 font-alagard text-xs text-white/60 hover:text-white"
			>
				CANCEL
			</button>
			<button
				onclick={handleConfirm}
				class="rounded bg-blue-600 px-4 py-2 font-alagard text-xs text-white hover:bg-blue-500"
			>
				CONFIRM
			</button>
		</div>
	</div>
</div>
