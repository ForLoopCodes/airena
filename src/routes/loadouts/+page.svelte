<script lang="ts">
	import type { Loadout, LoadoutUnit } from '$lib/types/loadout.js';
	import type { UnitClass } from '$lib/types/game.js';
	import SquadBuilder, { type SquadUnit } from '$lib/components/SquadBuilder.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import AnimatedBackground from '$lib/components/AnimatedBackground.svelte';
	import {
		FREE_MODEL,
		REASONING_CAPABLE_MODELS,
		REASONING_EFFORT_OPTIONS
	} from '$lib/utils/models.js';

	let { data } = $props();

	let loadouts = $state<Loadout[]>([]);

	$effect.pre(() => {
		loadouts = data.loadouts;
	});
	let editingId = $state<string | null>(null);
	let creatingNew = $state(false);

	let editName = $state('');
	let editModel = $state('');
	let editReasoningEffort = $state('off');
	let editUnits = $state<SquadUnit[]>([]);

	const showReasoningSelector = $derived(
		REASONING_CAPABLE_MODELS.has(editModel) || (editModel.trim() !== '' && editModel.trim() !== FREE_MODEL)
	);

	let saving = $state(false);
	let deletingId = $state<string | null>(null);
	let error = $state<string | null>(null);

	let sharingLoadout = $state<Loadout | null>(null);
	let shareTitle = $state('');
	let shareDesc = $state('');
	let shareVisibility = $state<'public' | 'friends' | 'private'>('friends');
	let shareLoading = $state(false);
	let shareError = $state<string | null>(null);

	const namedLoadouts = $derived(loadouts.filter((l) => !l.isLastUsed));
	const lastUsed = $derived(loadouts.find((l) => l.isLastUsed));

	function toSquadUnits(units: readonly LoadoutUnit[]): SquadUnit[] {
		return units.map((u) => ({
			unitClass: u.unitClass as UnitClass,
			name: u.name,
			prompt: u.prompt,
			maxTokens: u.maxTokens
		}));
	}

	function startEdit(loadout: Loadout) {
		editingId = loadout.id;
		creatingNew = false;
		editName = loadout.name;
		editModel = loadout.model;
		editReasoningEffort = loadout.reasoningEffort ?? 'off';
		editUnits = toSquadUnits(loadout.units);
	}

	function startCreate() {
		creatingNew = true;
		editingId = null;
		editName = '';
		editModel = FREE_MODEL;
		editReasoningEffort = 'off';
		editUnits = [
			{ unitClass: 'warrior', name: 'Vanguard', prompt: '', maxTokens: 1024 },
			{ unitClass: 'lancer', name: 'Piercer', prompt: '', maxTokens: 1024 },
			{ unitClass: 'archer', name: 'Hawkeye', prompt: '', maxTokens: 1024 },
			{ unitClass: 'monk', name: 'Lifebringer', prompt: '', maxTokens: 1024 },
			{ unitClass: 'scout', name: 'Shadow', prompt: '', maxTokens: 1024 }
		];
	}

	function cancelEdit() {
		editingId = null;
		creatingNew = false;
		error = null;
	}

	function buildUnitsPayload(): LoadoutUnit[] {
		return editUnits.map((u, i) => ({
			slotIndex: i,
			unitClass: u.unitClass,
			name: u.name,
			prompt: u.prompt,
			maxTokens: u.maxTokens
		}));
	}

	async function saveLoadout() {
		if (!editName.trim()) return;
		saving = true;
		error = null;

		try {
			const effortValue = editReasoningEffort !== 'off' ? editReasoningEffort : undefined;
			if (creatingNew) {
				const res = await fetch('/api/loadouts', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						name: editName.trim(),
						model: editModel,
						reasoningEffort: effortValue,
						units: buildUnitsPayload()
					})
				});
				if (!res.ok) {
					const body: { error?: string } | null = await res.json().catch(() => null);
					throw new Error(body?.error ?? 'Failed to create');
				}
				const { loadout } = await res.json();
				loadouts = [loadout, ...loadouts];
			} else if (editingId) {
				const res = await fetch(`/api/loadouts/${editingId}`, {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						name: editName.trim(),
						model: editModel,
						reasoningEffort: effortValue,
						units: buildUnitsPayload()
					})
				});
				if (!res.ok) {
					const body: { error?: string } | null = await res.json().catch(() => null);
					throw new Error(body?.error ?? 'Failed to update');
				}
				const { loadout } = await res.json();
				loadouts = loadouts.map((l) => (l.id === editingId ? loadout : l));
			}
			cancelEdit();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to save';
		} finally {
			saving = false;
		}
	}

	async function deleteLoadout(id: string) {
		deletingId = id;
		try {
			await fetch(`/api/loadouts/${id}`, { method: 'DELETE' });
			loadouts = loadouts.filter((l) => l.id !== id);
		} catch {
			// silently fail
		} finally {
			deletingId = null;
		}
	}

	function openShareModal(loadout: Loadout) {
		sharingLoadout = loadout;
		shareTitle = loadout.name;
		shareDesc = '';
		shareVisibility = 'friends';
		shareError = null;
	}

	async function submitShare() {
		if (!sharingLoadout || !shareTitle.trim()) return;
		shareLoading = true;
		shareError = null;
		try {
			const res = await fetch('/api/builds', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					loadoutId: sharingLoadout.id,
					title: shareTitle.trim(),
					description: shareDesc.trim(),
					visibility: shareVisibility
				})
			});
			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to share');
			}
			sharingLoadout = null;
		} catch (err) {
			shareError = err instanceof Error ? err.message : 'Failed to share';
		} finally {
			shareLoading = false;
		}
	}
</script>

<AnimatedBackground />
<div class="relative z-10 flex min-h-screen flex-col items-center px-4 py-8">
	<div class="w-full max-w-xl">
		<div class="mb-6 flex items-center justify-between">
			<a href="/" class="font-alagard text-sm text-white/60 hover:text-white">&larr; BACK</a>
			<h1 class="font-alagard text-2xl text-white">MY LOADOUTS</h1>
			<div class="w-16"></div>
		</div>

		<!-- Last Used -->
		{#if lastUsed}
			<div class="mb-4 rounded-lg border border-white/10 bg-white/5 p-3">
				<div class="flex items-center justify-between">
					<div>
						<span class="font-alagard text-xs text-yellow-400/80">LAST USED</span>
						<div class="font-mono text-[10px] text-white/40">
							{lastUsed.model} &bull; {lastUsed.units.map((u) => u.unitClass).join(', ')}
						</div>
					</div>
					<button
						onclick={() => startEdit(lastUsed)}
						class="font-alagard text-xs text-white/60 hover:text-white"
					>
						VIEW
					</button>
				</div>
			</div>
		{/if}

		<!-- Named loadouts list -->
		{#each namedLoadouts as loadout (loadout.id)}
			<div class="mb-2 rounded-lg border border-white/10 bg-white/5 p-3">
				<div class="flex items-center justify-between">
					<div>
						<div class="font-alagard text-sm text-white">{loadout.name}</div>
						<div class="font-mono text-[10px] text-white/40">
							{loadout.model} &bull; {loadout.units.map((u) => u.unitClass).join(', ')}
						</div>
					</div>
					<div class="flex gap-2">
						<button
							onclick={() => openShareModal(loadout)}
							class="font-alagard text-xs text-amber-400 hover:text-amber-300"
						>
							SHARE
						</button>
						<button
							onclick={() => startEdit(loadout)}
							class="font-alagard text-xs text-blue-400 hover:text-blue-300"
						>
							EDIT
						</button>
						<button
							onclick={() => deleteLoadout(loadout.id)}
							disabled={deletingId === loadout.id}
							class="font-alagard text-xs text-red-400 hover:text-red-300 disabled:opacity-50"
						>
							{#if deletingId === loadout.id}<Spinner size="w-3 h-3" />{:else}DEL{/if}
						</button>
					</div>
				</div>
			</div>
		{/each}

		<!-- Create new button -->
		{#if !creatingNew && !editingId}
			<button
				onclick={startCreate}
				class="mt-4 w-full rounded-lg border border-dashed border-white/20 py-3 font-alagard text-sm text-white/40 transition-colors hover:border-white/40 hover:text-white/60"
			>
				+ NEW LOADOUT
			</button>
		{/if}

		<!-- Edit / Create form -->
		{#if editingId || creatingNew}
			<div class="mt-4 rounded-lg border border-blue-500/30 bg-blue-500/5 p-4">
				<h3 class="mb-3 font-alagard text-sm text-white">
					{creatingNew ? 'CREATE LOADOUT' : 'EDIT LOADOUT'}
				</h3>

				<div class="mb-3">
					<label for="loadoutName" class="mb-1 block font-alagard text-xs text-white/60">NAME</label
					>
					<input
						id="loadoutName"
						type="text"
						bind:value={editName}
						maxlength={50}
						class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
						placeholder="My Loadout"
					/>
				</div>

				<div class="mb-3">
					<label for="loadoutModel" class="mb-1 block font-alagard text-xs text-white/60"
						>MODEL</label
					>
					<input
						id="loadoutModel"
						type="text"
						bind:value={editModel}
						placeholder={FREE_MODEL}
						class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
					/>
				</div>

				{#if showReasoningSelector}
					<div class="mb-3">
						<label for="loadoutReasoning" class="mb-1 block font-alagard text-xs text-white/60"
							>REASONING EFFORT</label
						>
						<select
							id="loadoutReasoning"
							bind:value={editReasoningEffort}
							class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white focus:border-blue-400 focus:outline-none"
						>
							{#each REASONING_EFFORT_OPTIONS as opt (opt.value)}
								<option value={opt.value}>{opt.label}</option>
							{/each}
						</select>
					</div>
				{/if}

				<SquadBuilder bind:squadUnits={editUnits} />

				{#if error}
					<p class="mt-2 font-alagard text-xs text-red-400">{error}</p>
				{/if}

				<div class="mt-3 flex justify-end gap-2">
					<button
						onclick={cancelEdit}
						class="rounded border border-white/20 px-4 py-2 font-alagard text-xs text-white/60 hover:text-white"
					>
						CANCEL
					</button>
					<button
						onclick={saveLoadout}
						disabled={!editName.trim() || saving}
						class="rounded bg-blue-600 px-4 py-2 font-alagard text-xs text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span class="inline-flex items-center gap-2">
							{#if saving}<Spinner size="w-3 h-3" />{/if}
							{creatingNew ? 'CREATE' : 'SAVE'}
						</span>
					</button>
				</div>
			</div>
		{/if}
	</div>
</div>

{#if sharingLoadout}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
		role="dialog"
		aria-modal="true"
	>
		<div class="w-full max-w-md rounded-lg border border-white/20 bg-gray-900 p-6">
			<h3 class="mb-4 font-alagard text-lg text-white">SHARE BUILD</h3>
			<div class="mb-3">
				<label for="shareTitle" class="mb-1 block font-alagard text-xs text-white/60">TITLE</label>
				<input
					id="shareTitle"
					type="text"
					bind:value={shareTitle}
					maxlength={100}
					class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white placeholder-white/20 focus:border-amber-400 focus:outline-none"
				/>
			</div>
			<div class="mb-3">
				<label for="shareDesc" class="mb-1 block font-alagard text-xs text-white/60"
					>DESCRIPTION (optional)</label
				>
				<textarea
					id="shareDesc"
					bind:value={shareDesc}
					maxlength={500}
					rows={3}
					class="w-full resize-none rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white placeholder-white/20 focus:border-amber-400 focus:outline-none"
				></textarea>
			</div>
			<div class="mb-4">
				<label for="shareVis" class="mb-1 block font-alagard text-xs text-white/60"
					>VISIBILITY</label
				>
				<select
					id="shareVis"
					bind:value={shareVisibility}
					class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white focus:border-amber-400 focus:outline-none"
				>
					<option value="public">Public</option>
					<option value="friends">Friends Only</option>
					<option value="private">Private</option>
				</select>
			</div>
			{#if shareError}
				<p class="mb-3 font-alagard text-xs text-red-400">{shareError}</p>
			{/if}
			<div class="flex justify-end gap-2">
				<button
					onclick={() => (sharingLoadout = null)}
					class="rounded border border-white/20 px-4 py-2 font-alagard text-xs text-white/60 hover:text-white"
				>
					CANCEL
				</button>
				<button
					onclick={submitShare}
					disabled={!shareTitle.trim() || shareLoading}
					class="rounded bg-amber-600 px-4 py-2 font-alagard text-xs text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span class="inline-flex items-center gap-2">
						{#if shareLoading}<Spinner size="w-3 h-3" />{/if}
						SHARE
					</span>
				</button>
			</div>
		</div>
	</div>
{/if}
