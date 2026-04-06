<script lang="ts">
	import type { UnitClass } from '$lib/types/game.js';
	import type { Loadout } from '$lib/types/loadout.js';
	import { getDefaultPrompt, getDefaultName } from '$lib/utils/defaultPrompts.js';
	import {
		FREE_MODEL,
		REASONING_CAPABLE_MODELS,
		REASONING_EFFORT_OPTIONS
	} from '$lib/utils/models.js';
	import UnitEditModal from './UnitEditModal.svelte';
	import UIButton from './ui/UIButton.svelte';
	import UISelect from './ui/UISelect.svelte';
	import UIInputField from './ui/UIInputField.svelte';
	import type { SquadUnit } from './SquadBuilder.svelte';

	import warriorIcon from '$lib/assets/Unit Icons/Warrior.png';
	import lancerIcon from '$lib/assets/Unit Icons/Lancer.png';
	import archerIcon from '$lib/assets/Unit Icons/Archer.png';
	import monkIcon from '$lib/assets/Unit Icons/Monk.png';
	import scoutIcon from '$lib/assets/Unit Icons/Scout.png';
	import { scale } from 'svelte/transition';

	const UNIT_ICON_MAP: Record<UnitClass, string> = {
		warrior: warriorIcon,
		lancer: lancerIcon,
		archer: archerIcon,
		monk: monkIcon,
		scout: scoutIcon
	};

	let {
		loadouts,
		onEquip,
		demo = false
	}: {
		loadouts: Loadout[];
		onEquip: (loadout: Loadout) => void;
		demo?: boolean;
	} = $props();

	function buildDefaults(): SquadUnit[] {
		const classes: UnitClass[] = ['warrior', 'lancer', 'archer', 'monk', 'scout'];
		return classes.map((cls, i) => ({
			unitClass: cls,
			name: getDefaultName(cls, i),
			prompt: getDefaultPrompt(cls),
			maxTokens: 1024
		}));
	}

	// Eagerly resolve the initial loadout from server data
	function getInitialLoadout(): Loadout | undefined {
		const lastUsed = loadouts.find((l) => l.isLastUsed);
		return lastUsed ?? loadouts[0];
	}
	const initialLoadout = getInitialLoadout();

	// Working state — initialize directly from saved loadout if available
	let editUnits = $state<SquadUnit[]>(
		initialLoadout
			? initialLoadout.units.map((u) => ({
					unitClass: u.unitClass as UnitClass,
					name: u.name,
					prompt: u.prompt,
					maxTokens: u.maxTokens
				}))
			: buildDefaults()
	);
	let model = $state(initialLoadout?.model ?? FREE_MODEL);
	let reasoningEffort = $state(initialLoadout?.reasoningEffort ?? 'off');
	let currentLoadoutId = $state<string | null>(initialLoadout?.id ?? null);
	let currentLoadoutName = $state(
		initialLoadout ? (initialLoadout.isLastUsed ? 'Last Used' : initialLoadout.name) : 'New Loadout'
	);

	const activeModel = $derived(model.trim() || FREE_MODEL);
	const showReasoningSelector = $derived(
		REASONING_CAPABLE_MODELS.has(activeModel) || (model.trim() !== '' && model.trim() !== FREE_MODEL)
	);

	// UI state
	let editingSlotIndex = $state<number | null>(null);
	let showOtherLoadouts = $state(false);

	const otherLoadouts = $derived(loadouts.filter((l) => l.id !== currentLoadoutId));

	function applyLoadout(loadout: Loadout) {
		editUnits = loadout.units.map((u) => ({
			unitClass: u.unitClass as UnitClass,
			name: u.name,
			prompt: u.prompt,
			maxTokens: u.maxTokens
		}));
		model = loadout.model;
		reasoningEffort = loadout.reasoningEffort ?? 'off';
		currentLoadoutId = loadout.id;
		currentLoadoutName = loadout.isLastUsed ? 'Last Used' : loadout.name;
	}

	function switchToLoadout(loadout: Loadout) {
		applyLoadout(loadout);
		showOtherLoadouts = false;
	}

	// Debounced auto-save: watches editUnits + model, skips first run
	let initialized = false;
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		// Read reactive deps
		const _units = editUnits.map((u) => `${u.unitClass}|${u.name}|${u.prompt}|${u.maxTokens}`);
		const _model = activeModel;
		const _reasoning = reasoningEffort;

		if (!initialized) {
			initialized = true;
			return;
		}

		if (demo) return;

		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			const currentActiveModel = activeModel;
			const effortValue = reasoningEffort !== 'off' ? reasoningEffort : undefined;
			const unitsPayload = editUnits.map((u, i) => ({
				slotIndex: i,
				unitClass: u.unitClass,
				name: u.name,
				prompt: u.prompt,
				maxTokens: u.maxTokens
			}));
			fetch('/api/loadouts/last-used', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: currentActiveModel,
					reasoningEffort: effortValue,
					units: unitsPayload
				})
			})
				.then((res) => {
					if (res.ok) {
						onEquip({
							id: currentLoadoutId ?? '__equipped__',
							name: currentLoadoutName,
							isLastUsed: true,
							model: currentActiveModel,
							reasoningEffort: effortValue as Loadout['reasoningEffort'],
							units: unitsPayload,
							createdAt: '',
							updatedAt: ''
						});
					} else {
						console.error('Loadout auto-save failed:', res.status);
					}
				})
				.catch((err) => {
					console.error('Loadout auto-save error:', err);
				});
		}, 500);

		return () => clearTimeout(saveTimer);
	});

	function handleUnitConfirm(updated: SquadUnit) {
		if (editingSlotIndex !== null) {
			editUnits[editingSlotIndex] = updated;
		}
		editingSlotIndex = null;
	}
</script>

<div class="w-full max-w-2xl">
	<div class="mb-2 flex flex-col justify-center text-center font-alagard text-xs text-white/50">
		{currentLoadoutName}
	</div>

	<!-- 5 unit icon slots -->
	<div class="flex w-2xl flex-wrap max-w-full justify-between">
		{#each editUnits as unit, i (i)}
			<UIButton
				variant="big"
				color="blue"
				scale={1}
				shape="square"
				width={120}
				height={160}
				onclick={() => {
					editingSlotIndex = i;
				}}
			>
				<div class="flex flex-col items-center">
					<img
						src={UNIT_ICON_MAP[unit.unitClass]}
						alt={unit.unitClass}
						class="h-10 w-10 sm:h-24 sm:w-24"
						style="image-rendering: pixelated;"
					/>
					<span class="font-alagard text-[9px] text-white capitalize sm:text-[14px]"
						>{unit.unitClass}</span
					>
				</div>
			</UIButton>
		{/each}
	</div>

	<!-- Model selector -->
	<div class="mt-3 flex w-full flex-col items-center justify-center gap-1.5 sm:flex-row">
		<UIInputField bind:value={model} scale={1} placeholder={FREE_MODEL} width={320} />
		{#if showReasoningSelector}
			<UISelect
				bind:value={reasoningEffort}
				scale={1}
				options={[...REASONING_EFFORT_OPTIONS]}
				width={100}
			/>
		{/if}
	</div>

	<!-- Other Loadouts -->
	<div class="mt-3 flex flex-col items-center gap-2">
		{#if otherLoadouts.length > 0}
			<div class="relative">
				<UIButton
					variant="big"
					color="blue"
					scale={1}
					width={110}
					height={110}
					shape="square"
					onclick={() => {
						showOtherLoadouts = !showOtherLoadouts;
					}}
				>
					<span class="font-alagard text-xs text-white drop-shadow">
						LOADOUTS {showOtherLoadouts ? '\u25B2' : '\u25BC'}
					</span>
				</UIButton>
				{#if showOtherLoadouts}
					<div
						class="absolute left-1/2 z-10 mt-1 w-64 -translate-x-1/2 rounded-lg border border-white/10 bg-gray-900/95 p-2 backdrop-blur-sm"
					>
						{#each otherLoadouts as loadout (loadout.id)}
							<button
								onclick={() => switchToLoadout(loadout)}
								class="w-full rounded px-2 py-1.5 text-left transition-colors hover:bg-white/10"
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
	</div>
</div>

{#if editingSlotIndex !== null}
	<UnitEditModal
		unit={editUnits[editingSlotIndex]}
		slotIndex={editingSlotIndex}
		onConfirm={handleUnitConfirm}
		onCancel={() => {
			editingSlotIndex = null;
		}}
	/>
{/if}
