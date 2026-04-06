<script lang="ts">
	import type { UnitClass } from '$lib/types/game.js';
	import UnitSlotEditor from './UnitSlotEditor.svelte';

	export type SquadUnit = {
		unitClass: UnitClass;
		name: string;
		prompt: string;
		maxTokens: number;
	};

	let {
		squadUnits = $bindable<SquadUnit[]>([])
	}: {
		squadUnits: SquadUnit[];
	} = $props();
</script>

<div class="flex flex-col gap-2">
	<div class="font-alagard text-xs text-white/60">SQUAD ({squadUnits.length}/5 units)</div>
	{#each squadUnits as unit, i (i)}
		<UnitSlotEditor
			index={i}
			bind:unitClass={unit.unitClass}
			bind:name={unit.name}
			bind:prompt={unit.prompt}
			bind:maxTokens={unit.maxTokens}
		/>
	{/each}
</div>
