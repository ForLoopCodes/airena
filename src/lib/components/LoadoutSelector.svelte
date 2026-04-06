<script lang="ts">
	import { onMount } from 'svelte';
	import type { Loadout } from '$lib/types/loadout.js';

	let { onSelect }: { onSelect: (loadout: Loadout) => void } = $props();

	let loadouts = $state<Loadout[]>([]);
	let open = $state(false);
	let loading = $state(true);

	onMount(() => {
		fetch('/api/loadouts')
			.then((r) => r.json())
			.then((data: { loadouts?: Loadout[] }) => {
				loadouts = data.loadouts ?? [];
				loading = false;
			})
			.catch(() => {
				loading = false;
			});
	});
</script>

{#if !loading && loadouts.length > 0}
	<div class="relative">
		<button
			onclick={() => { open = !open; }}
			class="rounded border border-white/20 bg-black/40 px-3 py-1 font-alagard text-xs text-white/60 hover:text-white"
		>
			LOAD PRESET
		</button>
		{#if open}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="absolute right-0 z-10 mt-1 max-h-48 w-64 overflow-y-auto rounded border border-white/20 bg-black/90 p-1 shadow-lg"
			>
				{#each loadouts as loadout (loadout.id)}
					<button
						onclick={() => { onSelect(loadout); open = false; }}
						class="w-full rounded px-2 py-1.5 text-left hover:bg-white/10"
					>
						<div class="font-alagard text-xs text-white">
							{loadout.isLastUsed ? 'Last Used' : loadout.name}
						</div>
						<div class="font-mono text-[9px] text-white/40">
							{loadout.model} &bull; {loadout.units.map((u) => u.unitClass).join(', ')}
						</div>
					</button>
				{/each}
			</div>
		{/if}
	</div>
{/if}
