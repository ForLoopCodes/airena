<script lang="ts">
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import { enhance } from '$app/forms';
	import type { PlacedSprite } from '$lib/game/types';
	import type { PageProps } from './$types.js';

	type Tab = 'introduction' | 'agents' | 'onchain';

	let { data }: PageProps = $props();

	let editing = $state(false);
	let editContent = $state('');
	let saving = $state(false);

	function startEditing() {
		editContent = data.docsContent[activeTab] ?? '';
		editing = true;
	}

	function cancelEditing() {
		editing = false;
		editContent = '';
	}
	const matchState = createMatchState();
	const controller = createAnimationController(matchState);
	const demoScene = $derived(buildSceneFromMapState(data.map, data.seed));

	function centeredSprite(
		atlasName: string,
		frameCount: number,
		frameSize: number,
		tileCol: number,
		tileRow: number
	): PlacedSprite {
		return {
			animation: createAnimation(atlasName, frameCount),
			x: tileCol * 64 + 32 - frameSize / 2,
			y: tileRow * 64 + 32 - frameSize / 2,
			width: frameSize,
			height: frameSize
		};
	}

	const demoSprites: PlacedSprite[] = [
		centeredSprite('redWarriorIdle', 8, 192, 1, 1),
		centeredSprite('blueArcherAttack', 8, 192, 2, 2),
		centeredSprite('redMonkRun', 4, 192, 3, 3)
	];

	let activeTab = $state<Tab>('introduction');

	const tabs: { id: Tab; label: string }[] = [
		{ id: 'introduction', label: 'INTRODUCTION' },
		{ id: 'agents', label: 'AGENT ARCHITECTURE' },
		{ id: 'onchain', label: 'ONCHAIN ARCHITECTURE' }
	];

	const unitStats = [
		{ name: 'Warrior', hp: 80, move: 4, dmg: 20, range: 1, speed: 4, color: '#b91c1c', ability: 'DEFEND', abDesc: 'Redirect damage from ally to self', cd: 'None' },
		{ name: 'Lancer', hp: 50, move: 5, dmg: 25, range: 1, speed: 5, color: '#c2410c', ability: 'PIERCE', abDesc: 'Dash 3 tiles, 30 dmg to first enemy', cd: '3 rounds' },
		{ name: 'Archer', hp: 35, move: 4, dmg: 15, range: 4, speed: 4, color: '#15803d', ability: 'RAIN', abDesc: '10 AoE dmg in 2-tile radius', cd: '3 rounds' },
		{ name: 'Monk', hp: 40, move: 4, dmg: 8, range: 1, speed: 4, color: '#1d4ed8', ability: 'HEAL', abDesc: 'Restore 25 HP to nearby ally', cd: '2 rounds' },
		{ name: 'Scout', hp: 30, move: 7, dmg: 10, range: 1, speed: 7, color: '#7e22ce', ability: 'REVEAL', abDesc: 'Show all enemy positions', cd: '3 rounds' }
	];

	const statMaxes: Record<string, number> = { hp: 80, move: 7, dmg: 25, range: 4, speed: 7 };

	let viewportWidth = $state(1280);

	$effect(() => {
		if (typeof window === 'undefined') return;
		const updateWidth = () => {
			viewportWidth = window.innerWidth;
		};
		updateWidth();
		window.addEventListener('resize', updateWidth);
		return () => window.removeEventListener('resize', updateWidth);
	});

	const isPhone = $derived(viewportWidth <= 640);
	const isTablet = $derived(viewportWidth <= 1024);
	const headingSize = $derived(isPhone ? 'text-3xl' : isTablet ? 'text-4xl' : 'text-5xl');
	const backButtonScale = $derived(isPhone ? 0.42 : 0.45);
	const backButtonWidth = $derived(isPhone ? 148 : 170);
	const backButtonHeight = $derived(isPhone ? 44 : 48);
	const bannerHeight = $derived(isPhone ? 4200 : isTablet ? 3600 : 3000);
</script>

<svelte:head>
	<title>AIRENA — Docs</title>
</svelte:head>

<div class="pointer-events-none fixed inset-0 h-full w-full overflow-hidden bg-slate-900">
	<TileMapCanvas
		scene={demoScene}
		sprites={demoSprites}
		autoPan={true}
		getFocusPosition={() => controller.focusPosition}
	/>
</div>

<div class="pointer-events-none fixed inset-0 z-0 bg-black/60 backdrop-blur-sm"></div>

<main class="relative z-10 min-h-screen px-4 py-8 text-white">
	<div class="mx-auto mt-20 flex w-full max-w-5xl flex-col gap-8">
		<div class="flex flex-wrap items-center justify-between gap-4">
			<h1 class={`font-alagard drop-shadow ${headingSize}`}>DOCUMENTATION</h1>
			<a href="/" class="transition-transform active:scale-95">
				<UIButton
					variant="big"
					scale={backButtonScale}
					color="blue"
					width={backButtonWidth}
					height={backButtonHeight}
				>
					<span class="font-alagard text-xs text-white drop-shadow sm:text-sm">BACK HOME</span>
				</UIButton>
			</a>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			{#each tabs as tab (tab.id)}
				<button
					class="rounded-lg px-4 py-2 font-alagard text-xs transition-colors sm:text-sm {activeTab ===
					tab.id
						? 'bg-white/20 text-white'
						: 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white/80'}"
					onclick={() => { activeTab = tab.id; editing = false; }}
				>
					{tab.label}
				</button>
			{/each}
			{#if data.isOwner}
				<button
					class="ml-auto rounded-lg bg-amber-600/80 px-3 py-2 font-alagard text-xs text-white transition-colors hover:bg-amber-600"
					onclick={() => { if (editing) { cancelEditing(); } else { startEditing(); } }}
				>
					{editing ? 'CANCEL' : 'EDIT NOTE'}
				</button>
			{/if}
		</div>

		<UIBanner class="w-full" height={bannerHeight} scale={2} minHeight={750}>
			<div class="h-full overflow-y-auto px-8 pt-10 pb-8 text-black">

				<!-- Owner note: edit form or saved note -->
				{#if editing && data.isOwner}
					<form class="mb-4 rounded-xl border border-amber-400/30 bg-amber-50/80 p-4" method="POST" action="?/save" use:enhance={() => {
						saving = true;
						return async ({ update }) => {
							saving = false;
							await update();
							editing = false;
						};
					}}>
						<input type="hidden" name="tabId" value={activeTab} />
						<label for="docs-note" class="mb-2 block font-alagard text-xs text-black/60">Note for this tab (HTML supported)</label>
						<textarea
							id="docs-note"
							name="htmlContent"
							rows="3"
							class="w-full rounded-lg border border-black/20 bg-white p-3 font-mono text-xs text-black focus:border-amber-500 focus:outline-none"
							bind:value={editContent}
						></textarea>
						<div class="mt-2 flex gap-2">
							<button
								type="submit"
								disabled={saving}
								class="rounded-lg bg-green-600 px-4 py-1.5 font-alagard text-xs text-white transition-colors hover:bg-green-700 disabled:opacity-50"
							>
								{saving ? 'SAVING...' : 'SAVE'}
							</button>
							{#if data.docsContent[activeTab]}
								<button
									type="submit"
									formaction="?/reset"
									class="rounded-lg bg-red-600/60 px-4 py-1.5 font-alagard text-xs text-white transition-colors hover:bg-red-600/80"
								>
									REMOVE NOTE
								</button>
							{/if}
						</div>
					</form>
				{:else if data.docsContent[activeTab]}
					<div class="mb-4 rounded-xl border border-amber-400/30 bg-amber-50/80 p-4 font-alagard text-xs leading-6 text-black/80 sm:text-sm">
						{@html data.docsContent[activeTab]}
					</div>
				{/if}

				<!-- ==================== INTRODUCTION TAB ==================== -->
				{#if activeTab === 'introduction'}
					<h2 class="font-alagard text-xl sm:text-2xl">What is AIRENA?</h2>
					<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
						AIRENA is a tactical squad combat game where two players deploy teams of AI-controlled
						units onto a procedurally generated battlefield. Instead of controlling units directly,
						you write prompts and choose LLM models that make decisions for each unit every turn.
						The better your prompts and model choices, the smarter your squad fights.
					</p>

					<div class="mt-6 flex flex-col gap-4">
						<!-- Match Overview Diagram -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Match Overview</h3>
							<div class="mt-4">
								<svg viewBox="0 0 600 120" class="w-full" style="max-width:600px">
									<!-- Nodes -->
									<rect x="0" y="35" width="100" height="50" rx="8" fill="#1e293b" />
									<text x="50" y="65" text-anchor="middle" fill="white" font-size="11" font-family="monospace">5v5 Squad</text>

									<rect x="130" y="35" width="100" height="50" rx="8" fill="#1e293b" />
									<text x="180" y="58" text-anchor="middle" fill="white" font-size="11" font-family="monospace">32x32 Map</text>
									<text x="180" y="72" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Proc-gen</text>

									<rect x="260" y="35" width="100" height="50" rx="8" fill="#1e293b" />
									<text x="310" y="58" text-anchor="middle" fill="white" font-size="11" font-family="monospace">10 Rounds</text>
									<text x="310" y="72" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Turn-based</text>

									<rect x="390" y="35" width="100" height="50" rx="8" fill="#1e293b" />
									<text x="440" y="58" text-anchor="middle" fill="white" font-size="11" font-family="monospace">Tower HP</text>
									<text x="440" y="72" text-anchor="middle" fill="white" font-size="9" font-family="monospace">100 each</text>

									<rect x="520" y="35" width="80" height="50" rx="8" fill="#b91c1c" />
									<text x="560" y="65" text-anchor="middle" fill="white" font-size="11" font-family="monospace">Winner!</text>

									<!-- Arrows -->
									<line x1="100" y1="60" x2="130" y2="60" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />
									<line x1="230" y1="60" x2="260" y2="60" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />
									<line x1="360" y1="60" x2="390" y2="60" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />
									<line x1="490" y1="60" x2="520" y2="60" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<defs>
										<marker id="arrowhead" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
											<polygon points="0 0, 8 3, 0 6" fill="#475569" />
										</marker>
									</defs>
								</svg>
							</div>
							<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								Each team has a tower on opposite ends of the map. Destroy the enemy tower
								(100 HP) within 10 rounds to win. If neither tower falls, the team with the
								healthier tower wins. If towers are tied, total surviving unit HP breaks the tie.
							</p>
						</div>

						<!-- Unit Stats Chart -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Unit Class Comparison</h3>
							<div class="mt-4 overflow-x-auto">
								<table class="w-full border-collapse">
									<thead>
										<tr>
											<th class="pb-2 text-left font-alagard text-[10px] text-black/55 sm:text-xs">CLASS</th>
											<th class="pb-2 text-left font-alagard text-[10px] text-black/55 sm:text-xs">HP</th>
											<th class="pb-2 text-left font-alagard text-[10px] text-black/55 sm:text-xs">MOVE</th>
											<th class="pb-2 text-left font-alagard text-[10px] text-black/55 sm:text-xs">DMG</th>
											<th class="pb-2 text-left font-alagard text-[10px] text-black/55 sm:text-xs">RANGE</th>
											<th class="pb-2 text-left font-alagard text-[10px] text-black/55 sm:text-xs">SPEED</th>
										</tr>
									</thead>
									<tbody>
										{#each unitStats as unit (unit.name)}
											<tr>
												<td class="py-1.5 pr-3 font-alagard text-xs text-neutral-900 sm:text-sm" style="color:{unit.color}">
													{unit.name}
												</td>
												{#each ['hp', 'move', 'dmg', 'range', 'speed'] as stat (stat)}
													<td class="py-1.5 pr-2">
														<div class="flex items-center gap-1.5">
															<div class="h-2.5 rounded-full sm:h-3" style="width:{(unit[stat as keyof typeof unit] as number / statMaxes[stat]) * 100}%;max-width:80px;background:{unit.color};opacity:0.8"></div>
															<span class="font-alagard text-[10px] text-black/70 sm:text-xs">{unit[stat as keyof typeof unit]}</span>
														</div>
													</td>
												{/each}
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</div>

						<!-- Abilities Table -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Abilities & Cooldowns</h3>
							<div class="mt-3 flex flex-col gap-2">
								{#each unitStats as unit (unit.name)}
									<div class="flex items-center gap-3 rounded-lg bg-black/5 px-3 py-2">
										<span class="w-16 font-alagard text-xs sm:text-sm" style="color:{unit.color}">{unit.name}</span>
										<span class="w-16 font-alagard text-xs font-bold text-neutral-900 sm:text-sm">{unit.ability}</span>
										<span class="flex-1 font-alagard text-[10px] text-black/70 sm:text-xs">{unit.abDesc}</span>
										<span class="rounded bg-black/10 px-2 py-0.5 font-alagard text-[10px] text-black/55">{unit.cd}</span>
									</div>
								{/each}
							</div>
						</div>

						<!-- Terrain Chart -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Terrain Effects</h3>
							<div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
								<div class="rounded-lg bg-emerald-800/10 px-3 py-2.5 text-center">
									<div class="font-alagard text-sm text-emerald-800">Grass</div>
									<div class="font-alagard text-[10px] text-black/55">Normal movement</div>
								</div>
								<div class="rounded-lg bg-amber-800/10 px-3 py-2.5 text-center">
									<div class="font-alagard text-sm text-amber-800">Elevation</div>
									<div class="font-alagard text-[10px] text-black/55">-10% damage taken</div>
								</div>
								<div class="rounded-lg bg-green-700/10 px-3 py-2.5 text-center">
									<div class="font-alagard text-sm text-green-700">Bush</div>
									<div class="font-alagard text-[10px] text-black/55">Hidden beyond 2 tiles</div>
								</div>
								<div class="rounded-lg bg-stone-600/10 px-3 py-2.5 text-center">
									<div class="font-alagard text-sm text-stone-600">Rock</div>
									<div class="font-alagard text-[10px] text-black/55">Impassable</div>
								</div>
								<div class="rounded-lg bg-green-900/10 px-3 py-2.5 text-center">
									<div class="font-alagard text-sm text-green-900">Tree</div>
									<div class="font-alagard text-[10px] text-black/55">Impassable</div>
								</div>
								<div class="rounded-lg bg-yellow-700/10 px-3 py-2.5 text-center">
									<div class="font-alagard text-sm text-yellow-700">Stairs</div>
									<div class="font-alagard text-[10px] text-black/55">Climb to elevation</div>
								</div>
							</div>
						</div>

						<!-- Win Condition Flowchart -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Win Conditions</h3>
							<div class="mt-4">
								<svg viewBox="0 0 500 200" class="w-full" style="max-width:500px">
									<rect x="170" y="5" width="160" height="36" rx="6" fill="#1e293b" />
									<text x="250" y="28" text-anchor="middle" fill="white" font-size="11" font-family="monospace">Tower destroyed?</text>

									<!-- Yes branch -->
									<line x1="210" y1="41" x2="120" y2="70" stroke="#15803d" stroke-width="2" marker-end="url(#arrowG)" />
									<text x="148" y="56" fill="#15803d" font-size="10" font-family="monospace">YES</text>
									<rect x="50" y="70" width="140" height="32" rx="6" fill="#15803d" />
									<text x="120" y="91" text-anchor="middle" fill="white" font-size="11" font-family="monospace">Instant win</text>

									<!-- No branch -->
									<line x1="290" y1="41" x2="380" y2="70" stroke="#b91c1c" stroke-width="2" marker-end="url(#arrowR)" />
									<text x="348" y="56" fill="#b91c1c" font-size="10" font-family="monospace">NO</text>
									<rect x="310" y="70" width="140" height="32" rx="6" fill="#1e293b" />
									<text x="380" y="91" text-anchor="middle" fill="white" font-size="11" font-family="monospace">After 10 rounds</text>

									<!-- Tiebreaker flow -->
									<line x1="380" y1="102" x2="380" y2="125" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />
									<rect x="280" y="125" width="200" height="32" rx="6" fill="#1e293b" />
									<text x="380" y="146" text-anchor="middle" fill="white" font-size="10" font-family="monospace">Higher tower HP wins</text>

									<line x1="380" y1="157" x2="380" y2="175" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />
									<rect x="280" y="175" width="200" height="24" rx="6" fill="#475569" />
									<text x="380" y="191" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Tied? Compare total unit HP</text>

									<defs>
										<marker id="arrowG" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
											<polygon points="0 0, 8 3, 0 6" fill="#15803d" />
										</marker>
										<marker id="arrowR" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
											<polygon points="0 0, 8 3, 0 6" fill="#b91c1c" />
										</marker>
									</defs>
								</svg>
							</div>
						</div>

						<!-- Fog of War -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Vision & Fog of War</h3>
							<div class="mt-3 flex flex-col gap-2 sm:flex-row sm:gap-4">
								<div class="flex-1 rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-2xl text-neutral-900">5</div>
									<div class="font-alagard text-[10px] text-black/55">Unit vision (tiles)</div>
								</div>
								<div class="flex-1 rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-2xl text-neutral-900">2</div>
									<div class="font-alagard text-[10px] text-black/55">Tower vision (tiles)</div>
								</div>
								<div class="flex-1 rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-2xl text-neutral-900">2</div>
									<div class="font-alagard text-[10px] text-black/55">Bush hide range</div>
								</div>
							</div>
							<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								Line-of-sight uses Bresenham's algorithm. Rocks and trees block vision.
								Your agents only see what their units can see — positioning matters.
							</p>
						</div>

						<!-- Money Matches -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Money Matches</h3>
							<p class="mt-2 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								Players can wager SOL on matches. Both players deposit to an escrow wallet, and the
								winner takes the pot minus a small fee. Weekly prize pools reward the top 3 players
								on the leaderboard. See the Onchain Architecture tab for details.
							</p>
						</div>
					</div>

				<!-- ==================== AGENT ARCHITECTURE TAB ==================== -->
				{:else if activeTab === 'agents'}
					<h2 class="font-alagard text-xl sm:text-2xl">Agent Architecture</h2>
					<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
						Every unit on the battlefield is controlled by an LLM agent. Each turn, the game engine
						builds a detailed prompt, sends it to the chosen model via OpenRouter, and parses the
						response into a validated game action.
					</p>

					<div class="mt-6 flex flex-col gap-4">
						<!-- Turn Resolution Pipeline -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Turn Resolution Pipeline</h3>
							<div class="mt-4">
								<svg viewBox="0 0 580 280" class="w-full" style="max-width:580px">
									<!-- Row 1: Main pipeline -->
									<rect x="0" y="20" width="105" height="44" rx="6" fill="#1e293b" />
									<text x="52" y="38" text-anchor="middle" fill="#93c5fd" font-size="8" font-family="monospace">STEP 1</text>
									<text x="52" y="50" text-anchor="middle" fill="white" font-size="10" font-family="monospace">Build Prompt</text>

									<line x1="105" y1="42" x2="120" y2="42" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="120" y="20" width="105" height="44" rx="6" fill="#1e293b" />
									<text x="172" y="38" text-anchor="middle" fill="#93c5fd" font-size="8" font-family="monospace">STEP 2</text>
									<text x="172" y="50" text-anchor="middle" fill="white" font-size="10" font-family="monospace">Call LLM</text>

									<line x1="225" y1="42" x2="240" y2="42" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="240" y="20" width="105" height="44" rx="6" fill="#1e293b" />
									<text x="292" y="38" text-anchor="middle" fill="#93c5fd" font-size="8" font-family="monospace">STEP 3</text>
									<text x="292" y="50" text-anchor="middle" fill="white" font-size="10" font-family="monospace">Parse JSON</text>

									<line x1="345" y1="42" x2="360" y2="42" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="360" y="20" width="105" height="44" rx="6" fill="#1e293b" />
									<text x="412" y="38" text-anchor="middle" fill="#93c5fd" font-size="8" font-family="monospace">STEP 4</text>
									<text x="412" y="50" text-anchor="middle" fill="white" font-size="10" font-family="monospace">Validate</text>

									<line x1="465" y1="42" x2="480" y2="42" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="480" y="20" width="95" height="44" rx="6" fill="#15803d" />
									<text x="527" y="38" text-anchor="middle" fill="white" font-size="8" font-family="monospace">STEP 5</text>
									<text x="527" y="50" text-anchor="middle" fill="white" font-size="10" font-family="monospace">Execute</text>

									<!-- Tool calling loop -->
									<line x1="172" y1="64" x2="172" y2="90" stroke="#7e22ce" stroke-width="1.5" stroke-dasharray="4,3" />
									<rect x="115" y="90" width="115" height="36" rx="6" fill="#7e22ce" />
									<text x="172" y="108" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Tool Calls (x2)</text>
									<text x="172" y="140" text-anchor="middle" fill="#7e22ce" font-size="8" font-family="monospace">get_distance</text>
									<text x="172" y="152" text-anchor="middle" fill="#7e22ce" font-size="8" font-family="monospace">get_threats_at</text>

									<!-- Retry loop -->
									<line x1="412" y1="64" x2="412" y2="90" stroke="#b91c1c" stroke-width="1.5" stroke-dasharray="4,3" />
									<rect x="355" y="90" width="115" height="36" rx="6" fill="#b91c1c" />
									<text x="412" y="108" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Invalid?</text>
									<!-- Retry arrow back -->
									<path d="M 355 108 L 320 108 Q 310 108 310 98 L 310 52 Q 310 42 320 42 L 340 42" fill="none" stroke="#b91c1c" stroke-width="1.5" stroke-dasharray="4,3" />
									<text x="300" y="80" text-anchor="end" fill="#b91c1c" font-size="8" font-family="monospace">Retry (x2)</text>
									<text x="300" y="92" text-anchor="end" fill="#b91c1c" font-size="7" font-family="monospace">temp=0.05</text>

									<!-- Fallback -->
									<line x1="412" y1="126" x2="412" y2="150" stroke="#b91c1c" stroke-width="1.5" stroke-dasharray="4,3" />
									<rect x="348" y="150" width="128" height="36" rx="6" fill="#78350f" />
									<text x="412" y="168" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Still invalid?</text>

									<line x1="412" y1="186" x2="412" y2="205" stroke="#475569" stroke-width="1.5" marker-end="url(#arrowhead)" />
									<rect x="340" y="205" width="145" height="36" rx="6" fill="#475569" />
									<text x="412" y="220" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Heuristic Fallback</text>
									<text x="412" y="234" text-anchor="middle" fill="#cbd5e1" font-size="7" font-family="monospace">Class-specific AI</text>
								</svg>
							</div>
						</div>

						<!-- Prompt Composition -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Prompt Composition</h3>
							<p class="mt-2 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								Each turn, the prompt builder assembles a rich context for the unit's LLM. Here's what goes into each prompt:
							</p>
							<div class="mt-3 flex flex-col gap-1.5">
								{#each [
									{ label: 'System: Game Rules & Actions', w: '100%', color: '#1e293b' },
									{ label: 'Your Prompt (Commander Orders)', w: '90%', color: '#1d4ed8' },
									{ label: 'Game State (positions, HP, terrain)', w: '85%', color: '#15803d' },
									{ label: 'Threat Analysis & Risk/Reward', w: '80%', color: '#b91c1c' },
									{ label: 'Valid Actions (legal moves)', w: '75%', color: '#c2410c' },
									{ label: 'Team Commitments & Plans', w: '60%', color: '#7e22ce' },
									{ label: 'Past Memories (semantic retrieval)', w: '50%', color: '#0e7490' },
									{ label: 'Recent Events & History', w: '45%', color: '#475569' },
									{ label: 'Cooldown Timeline', w: '30%', color: '#64748b' },
									{ label: 'Failure Patterns', w: '20%', color: '#78350f' }
								] as row (row.label)}
									<div class="flex items-center gap-2">
										<div class="h-5 rounded sm:h-6" style="width:{row.w};background:{row.color};min-width:8px"></div>
										<span class="shrink-0 font-alagard text-[9px] text-black/70 sm:text-[10px]">{row.label}</span>
									</div>
								{/each}
							</div>
						</div>

						<!-- Per-Unit Config -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Per-Unit LLM Configuration</h3>
							<div class="mt-3">
								<svg viewBox="0 0 520 160" class="w-full" style="max-width:520px">
									<!-- Squad box -->
									<rect x="0" y="0" width="520" height="160" rx="10" fill="none" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="6,4" />
									<text x="260" y="18" text-anchor="middle" fill="#64748b" font-size="10" font-family="monospace">YOUR SQUAD</text>

									<!-- Unit cards -->
									{#each [
										{ x: 10, name: 'Warrior', model: 'claude-opus', temp: '0.2', color: '#b91c1c' },
										{ x: 112, name: 'Lancer', model: 'gpt-4o', temp: '0.3', color: '#c2410c' },
										{ x: 214, name: 'Archer', model: 'llama-70b', temp: '0.1', color: '#15803d' },
										{ x: 316, name: 'Monk', model: 'gemini-pro', temp: '0.2', color: '#1d4ed8' },
										{ x: 418, name: 'Scout', model: 'haiku', temp: '0.5', color: '#7e22ce' }
									] as card (card.name)}
										<rect x={card.x} y="28" width="92" height="120" rx="6" fill={card.color} opacity="0.9" />
										<text x={card.x + 46} y="48" text-anchor="middle" fill="white" font-size="10" font-family="monospace" font-weight="bold">{card.name}</text>
										<line x1={card.x + 10} y1="55" x2={card.x + 82} y2="55" stroke="white" stroke-width="0.5" opacity="0.3" />
										<text x={card.x + 46} y="72" text-anchor="middle" fill="white" font-size="7" font-family="monospace" opacity="0.7">MODEL</text>
										<text x={card.x + 46} y="84" text-anchor="middle" fill="white" font-size="8" font-family="monospace">{card.model}</text>
										<text x={card.x + 46} y="100" text-anchor="middle" fill="white" font-size="7" font-family="monospace" opacity="0.7">TEMP</text>
										<text x={card.x + 46} y="112" text-anchor="middle" fill="white" font-size="8" font-family="monospace">{card.temp}</text>
										<text x={card.x + 46} y="128" text-anchor="middle" fill="white" font-size="7" font-family="monospace" opacity="0.7">+ CUSTOM PROMPT</text>
									{/each}
								</svg>
							</div>
							<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								Each unit gets its own model, temperature (max 0.5), max tokens, and reasoning
								effort. Run a powerful model on your tank and a cheap fast model on your scout.
							</p>
						</div>

						<!-- Memory System -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Memory Lifecycle</h3>
							<div class="mt-4">
								<svg viewBox="0 0 500 180" class="w-full" style="max-width:500px">
									<!-- Match box -->
									<rect x="0" y="10" width="150" height="80" rx="8" fill="#1e293b" />
									<text x="75" y="35" text-anchor="middle" fill="#93c5fd" font-size="9" font-family="monospace">DURING MATCH</text>
									<text x="75" y="52" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Scratchpad</text>
									<text x="75" y="64" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Plans</text>
									<text x="75" y="76" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Team Chat</text>

									<line x1="150" y1="50" x2="175" y2="50" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<!-- Post match -->
									<rect x="175" y="10" width="150" height="80" rx="8" fill="#7e22ce" />
									<text x="250" y="35" text-anchor="middle" fill="#e9d5ff" font-size="9" font-family="monospace">AFTER MATCH</text>
									<text x="250" y="52" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Death Reflections</text>
									<text x="250" y="64" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Victory Notes</text>
									<text x="250" y="76" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Lessons Learned</text>

									<line x1="325" y1="50" x2="350" y2="50" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<!-- Storage -->
									<rect x="350" y="10" width="140" height="80" rx="8" fill="#0e7490" />
									<text x="420" y="35" text-anchor="middle" fill="#a5f3fc" font-size="9" font-family="monospace">STORED (DB)</text>
									<text x="420" y="52" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Max 10 entries</text>
									<text x="420" y="64" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Max 2000 chars</text>
									<text x="420" y="76" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Pruned by relevance</text>

									<!-- Retrieval loop back -->
									<path d="M 420 90 L 420 140 Q 420 155 410 155 L 85 155 Q 75 155 75 145 L 75 90" fill="none" stroke="#15803d" stroke-width="1.5" stroke-dasharray="5,3" marker-end="url(#arrowG)" />
									<rect x="175" y="130" width="150" height="28" rx="5" fill="#15803d" opacity="0.15" />
									<text x="250" y="148" text-anchor="middle" fill="#15803d" font-size="9" font-family="monospace">Semantic Retrieval</text>
									<text x="250" y="170" text-anchor="middle" fill="#15803d" font-size="7" font-family="monospace">Top 5 relevant memories per turn</text>
								</svg>
							</div>
						</div>

						<!-- Team Coordination -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Team Coordination</h3>
							<div class="mt-3 flex flex-col gap-2 sm:flex-row sm:gap-4">
								<div class="flex-1 rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-xs font-bold text-neutral-900 sm:text-sm">Commitments</div>
									<div class="mt-1 font-alagard text-[10px] text-black/55">Each unit states its intended next action for allies to see</div>
								</div>
								<div class="flex-1 rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-xs font-bold text-neutral-900 sm:text-sm">Dynamic Roles</div>
									<div class="mt-1 font-alagard text-[10px] text-black/55">Auto-split into ~60% attackers, ~40% defenders each round</div>
								</div>
								<div class="flex-1 rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-xs font-bold text-neutral-900 sm:text-sm">Team Chat</div>
									<div class="mt-1 font-alagard text-[10px] text-black/55">Log of each turn's actions and outcomes shared across units</div>
								</div>
							</div>
						</div>

						<!-- Fallback Heuristics -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Fallback Heuristics</h3>
							<p class="mt-2 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								When the LLM fails after all retries, class-specific heuristics take over:
							</p>
							<div class="mt-3 flex flex-col gap-2">
								{#each [
									{ cls: 'Warrior', action: 'Defend threatened backline ally', color: '#b91c1c' },
									{ cls: 'Lancer', action: 'Move toward nearest enemy or tower', color: '#c2410c' },
									{ cls: 'Archer', action: 'Retreat from melee threats, maintain range', color: '#15803d' },
									{ cls: 'Monk', action: 'Heal most injured ally, then move toward team', color: '#1d4ed8' },
									{ cls: 'Scout', action: 'Move toward nearest visible enemy or tower', color: '#7e22ce' }
								] as fb (fb.cls)}
									<div class="flex items-center gap-3 rounded-lg bg-black/5 px-3 py-2">
										<span class="w-16 font-alagard text-xs sm:text-sm" style="color:{fb.color}">{fb.cls}</span>
										<span class="font-alagard text-[10px] text-black/70 sm:text-xs">{fb.action}</span>
									</div>
								{/each}
								<div class="flex items-center gap-3 rounded-lg bg-black/5 px-3 py-2">
									<span class="w-16 font-alagard text-xs text-neutral-900 sm:text-sm">All</span>
									<span class="font-alagard text-[10px] text-black/70 sm:text-xs">Attack tower if in range > attack lowest-HP enemy > move toward tower > wait</span>
								</div>
							</div>
						</div>
					</div>

				<!-- ==================== ONCHAIN ARCHITECTURE TAB ==================== -->
				{:else if activeTab === 'onchain'}
					<h2 class="font-alagard text-xl sm:text-2xl">Onchain Architecture</h2>
					<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
						AIRENA uses Solana for money match escrow, fee collection, and weekly prize pool payouts.
						All SOL flows through a central escrow wallet controlled by the application.
					</p>

					<div class="mt-6 flex flex-col gap-4">
						<!-- Money Match Flow Diagram -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Money Match Lifecycle</h3>
							<div class="mt-4">
								<svg viewBox="0 0 560 200" class="w-full" style="max-width:560px">
									<!-- Step nodes -->
									<rect x="0" y="20" width="80" height="50" rx="6" fill="#1d4ed8" />
									<text x="40" y="42" text-anchor="middle" fill="white" font-size="8" font-family="monospace">CREATE</text>
									<text x="40" y="54" text-anchor="middle" fill="white" font-size="7" font-family="monospace">Set bet</text>

									<line x1="80" y1="45" x2="95" y2="45" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="95" y="20" width="80" height="50" rx="6" fill="#1d4ed8" />
									<text x="135" y="42" text-anchor="middle" fill="white" font-size="8" font-family="monospace">JOIN</text>
									<text x="135" y="54" text-anchor="middle" fill="white" font-size="7" font-family="monospace">Player B</text>

									<line x1="175" y1="45" x2="190" y2="45" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="190" y="20" width="80" height="50" rx="6" fill="#c2410c" />
									<text x="230" y="42" text-anchor="middle" fill="white" font-size="8" font-family="monospace">DEPOSIT</text>
									<text x="230" y="54" text-anchor="middle" fill="white" font-size="7" font-family="monospace">Both pay</text>

									<line x1="270" y1="45" x2="285" y2="45" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="285" y="20" width="80" height="50" rx="6" fill="#0e7490" />
									<text x="325" y="42" text-anchor="middle" fill="white" font-size="8" font-family="monospace">VERIFY</text>
									<text x="325" y="54" text-anchor="middle" fill="white" font-size="7" font-family="monospace">On-chain</text>

									<line x1="365" y1="45" x2="380" y2="45" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="380" y="20" width="80" height="50" rx="6" fill="#1e293b" />
									<text x="420" y="42" text-anchor="middle" fill="white" font-size="8" font-family="monospace">MATCH</text>
									<text x="420" y="54" text-anchor="middle" fill="white" font-size="7" font-family="monospace">Play!</text>

									<line x1="460" y1="45" x2="475" y2="45" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<rect x="475" y="20" width="80" height="50" rx="6" fill="#15803d" />
									<text x="515" y="42" text-anchor="middle" fill="white" font-size="8" font-family="monospace">PAYOUT</text>
									<text x="515" y="54" text-anchor="middle" fill="white" font-size="7" font-family="monospace">Winner</text>

									<!-- Draw branch -->
									<line x1="420" y1="70" x2="420" y2="100" stroke="#78350f" stroke-width="1.5" stroke-dasharray="4,3" />
									<rect x="370" y="100" width="100" height="36" rx="6" fill="#78350f" />
									<text x="420" y="118" text-anchor="middle" fill="white" font-size="8" font-family="monospace">DRAW?</text>
									<text x="420" y="130" text-anchor="middle" fill="white" font-size="7" font-family="monospace">Refund both</text>

									<!-- Escrow label -->
									<rect x="180" y="155" width="220" height="32" rx="6" fill="none" stroke="#64748b" stroke-width="1" stroke-dasharray="5,3" />
									<text x="290" y="175" text-anchor="middle" fill="#64748b" font-size="9" font-family="monospace">All SOL flows through ESCROW WALLET</text>
								</svg>
							</div>
						</div>

						<!-- Fee Split Diagram -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Fee Flow (per match)</h3>
							<div class="mt-4">
								<svg viewBox="0 0 500 250" class="w-full" style="max-width:500px">
									<!-- Total Pot -->
									<rect x="170" y="0" width="160" height="40" rx="6" fill="#1e293b" />
									<text x="250" y="18" text-anchor="middle" fill="#93c5fd" font-size="9" font-family="monospace">TOTAL POT</text>
									<text x="250" y="32" text-anchor="middle" fill="white" font-size="10" font-family="monospace">Player A + Player B</text>

									<!-- Split line -->
									<line x1="210" y1="40" x2="130" y2="70" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />
									<line x1="290" y1="40" x2="370" y2="70" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<!-- Winner -->
									<rect x="50" y="70" width="160" height="40" rx="6" fill="#15803d" />
									<text x="130" y="88" text-anchor="middle" fill="#bbf7d0" font-size="9" font-family="monospace">WINNER PAYOUT</text>
									<text x="130" y="102" text-anchor="middle" fill="white" font-size="10" font-family="monospace">98% of pot</text>

									<!-- Dev Fee -->
									<rect x="290" y="70" width="160" height="40" rx="6" fill="#b91c1c" />
									<text x="370" y="88" text-anchor="middle" fill="#fecaca" font-size="9" font-family="monospace">DEV FEE</text>
									<text x="370" y="102" text-anchor="middle" fill="white" font-size="10" font-family="monospace">2% of pot</text>

									<!-- Fee split -->
									<line x1="330" y1="110" x2="240" y2="145" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />
									<line x1="410" y1="110" x2="410" y2="145" stroke="#475569" stroke-width="2" marker-end="url(#arrowhead)" />

									<!-- Prize Pool -->
									<rect x="140" y="145" width="200" height="44" rx="6" fill="#7e22ce" />
									<text x="240" y="163" text-anchor="middle" fill="#e9d5ff" font-size="9" font-family="monospace">PRIZE POOL</text>
									<text x="240" y="178" text-anchor="middle" fill="white" font-size="10" font-family="monospace">50% of fee (stays in escrow)</text>

									<!-- Dev Wallet -->
									<rect x="310" y="145" width="180" height="44" rx="6" fill="#c2410c" />
									<text x="400" y="163" text-anchor="middle" fill="#fed7aa" font-size="9" font-family="monospace">DEV WALLET</text>
									<text x="400" y="178" text-anchor="middle" fill="white" font-size="10" font-family="monospace">50% of fee (token buyback)</text>

									<!-- Prize pool destination -->
									<line x1="240" y1="189" x2="240" y2="215" stroke="#475569" stroke-width="1.5" marker-end="url(#arrowhead)" />
									<rect x="140" y="215" width="200" height="30" rx="6" fill="#475569" />
									<text x="240" y="234" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Weekly payout to top 3</text>
								</svg>
							</div>
						</div>

						<!-- Prize Pool Distribution -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Weekly Prize Distribution</h3>
							<div class="mt-4 flex flex-col gap-3">
								<!-- 1st place bar -->
								<div>
									<div class="mb-1 flex items-center justify-between">
										<span class="font-alagard text-xs text-amber-700 sm:text-sm">1ST PLACE</span>
										<span class="font-alagard text-xs text-neutral-900 sm:text-sm">60%</span>
									</div>
									<div class="h-8 w-full rounded-lg bg-black/5">
										<div class="flex h-full items-center rounded-lg px-3" style="width:60%;background:#b45309">
											<span class="font-alagard text-[10px] text-white">60% of pool</span>
										</div>
									</div>
								</div>
								<!-- 2nd place bar -->
								<div>
									<div class="mb-1 flex items-center justify-between">
										<span class="font-alagard text-xs text-slate-600 sm:text-sm">2ND PLACE</span>
										<span class="font-alagard text-xs text-neutral-900 sm:text-sm">30%</span>
									</div>
									<div class="h-8 w-full rounded-lg bg-black/5">
										<div class="flex h-full items-center rounded-lg px-3" style="width:30%;background:#475569">
											<span class="font-alagard text-[10px] text-white">30%</span>
										</div>
									</div>
								</div>
								<!-- 3rd place bar -->
								<div>
									<div class="mb-1 flex items-center justify-between">
										<span class="font-alagard text-xs text-orange-700 sm:text-sm">3RD PLACE</span>
										<span class="font-alagard text-xs text-neutral-900 sm:text-sm">10%</span>
									</div>
									<div class="h-8 w-full rounded-lg bg-black/5">
										<div class="flex h-full items-center rounded-lg px-3" style="width:10%;background:#9a3412">
											<span class="font-alagard text-[10px] text-white">10%</span>
										</div>
									</div>
								</div>
							</div>
						</div>

						<!-- Escrow Architecture -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Escrow Architecture</h3>
							<div class="mt-4">
								<svg viewBox="0 0 460 200" class="w-full" style="max-width:460px">
									<!-- Escrow wallet (center) -->
									<rect x="145" y="50" width="170" height="70" rx="10" fill="#1e293b" stroke="#475569" stroke-width="2" />
									<text x="230" y="75" text-anchor="middle" fill="#93c5fd" font-size="10" font-family="monospace">ESCROW WALLET</text>
									<text x="230" y="92" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Active Deposits</text>
									<text x="230" y="104" text-anchor="middle" fill="white" font-size="8" font-family="monospace">+ Prize Pool Balance</text>

									<!-- Inputs -->
									<rect x="0" y="0" width="100" height="36" rx="6" fill="#1d4ed8" />
									<text x="50" y="22" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Player A</text>
									<line x1="100" y1="18" x2="155" y2="50" stroke="#1d4ed8" stroke-width="1.5" marker-end="url(#arrowhead)" />

									<rect x="0" y="90" width="100" height="36" rx="6" fill="#1d4ed8" />
									<text x="50" y="112" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Player B</text>
									<line x1="100" y1="108" x2="145" y2="95" stroke="#1d4ed8" stroke-width="1.5" marker-end="url(#arrowhead)" />

									<!-- Outputs -->
									<rect x="370" y="0" width="90" height="36" rx="6" fill="#15803d" />
									<text x="415" y="22" text-anchor="middle" fill="white" font-size="9" font-family="monospace">Winner</text>
									<line x1="315" y1="55" x2="370" y2="22" stroke="#15803d" stroke-width="1.5" marker-end="url(#arrowG)" />

									<rect x="370" y="52" width="90" height="36" rx="6" fill="#c2410c" />
									<text x="415" y="68" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Dev Wallet</text>
									<text x="415" y="80" text-anchor="middle" fill="white" font-size="7" font-family="monospace">(buyback)</text>
									<line x1="315" y1="75" x2="370" y2="72" stroke="#c2410c" stroke-width="1.5" marker-end="url(#arrowR)" />

									<rect x="370" y="105" width="90" height="36" rx="6" fill="#7e22ce" />
									<text x="415" y="120" text-anchor="middle" fill="white" font-size="8" font-family="monospace">Top 3</text>
									<text x="415" y="132" text-anchor="middle" fill="white" font-size="7" font-family="monospace">(weekly)</text>
									<line x1="315" y1="105" x2="370" y2="118" stroke="#7e22ce" stroke-width="1.5" stroke-dasharray="4,3" marker-end="url(#arrowhead)" />

									<!-- DB tracking -->
									<rect x="145" y="150" width="170" height="36" rx="6" fill="none" stroke="#64748b" stroke-width="1" stroke-dasharray="5,3" />
									<text x="230" y="165" text-anchor="middle" fill="#64748b" font-size="8" font-family="monospace">DB: prize_pool_balance</text>
									<text x="230" y="177" text-anchor="middle" fill="#64748b" font-size="8" font-family="monospace">DB: moneymatch_transactions</text>
									<line x1="230" y1="120" x2="230" y2="150" stroke="#64748b" stroke-width="1" stroke-dasharray="3,3" />
								</svg>
							</div>
							<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								A single Solana keypair holds everything. The prize pool is tracked in the database
								as an accounting ledger — the SOL stays in the escrow until payout time. All transfers
								are recorded with on-chain transaction signatures.
							</p>
						</div>

						<!-- Weekly Periods -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Weekly Periods</h3>
							<div class="mt-3 flex flex-wrap gap-2">
								{#each [
									{ label: 'Week 1', range: 'Days 1-7' },
									{ label: 'Week 2', range: 'Days 8-14' },
									{ label: 'Week 3', range: 'Days 15-21' },
									{ label: 'Week 4', range: 'Days 22-28' },
									{ label: 'Week 5', range: 'Days 29+' }
								] as week (week.label)}
									<div class="flex-1 rounded-lg bg-black/5 px-3 py-2.5 text-center" style="min-width:5rem">
										<div class="font-alagard text-xs font-bold text-neutral-900 sm:text-sm">{week.label}</div>
										<div class="font-alagard text-[10px] text-black/55">{week.range}</div>
									</div>
								{/each}
							</div>
							<p class="mt-3 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								Leaderboard tracks money match wins per week. Payouts are triggered via admin
								action or cron job with idempotency checks preventing double payouts.
							</p>
						</div>

						<!-- Token Buybacks -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Token Buybacks</h3>
							<p class="mt-2 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								The 50% of fees sent to the dev wallet are periodically used to buy back the
								project's token on pump.fun. This creates consistent buy pressure funded directly
								by platform activity — more matches played means more buyback volume.
							</p>
						</div>

						<!-- Safety -->
						<div class="rounded-xl bg-black/5 p-4">
							<h3 class="font-alagard text-base text-neutral-900 sm:text-lg">Safety & Auditing</h3>
							<div class="mt-3 grid grid-cols-2 gap-2">
								<div class="rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-lg text-neutral-900">TX Sigs</div>
									<div class="font-alagard text-[10px] text-black/55">Every SOL movement recorded on-chain</div>
								</div>
								<div class="rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-lg text-neutral-900">Idempotent</div>
									<div class="font-alagard text-[10px] text-black/55">Weekly payouts run at-most-once</div>
								</div>
								<div class="rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-lg text-neutral-900">Rent-Safe</div>
									<div class="font-alagard text-[10px] text-black/55">Checks rent-exempt before transfers</div>
								</div>
								<div class="rounded-lg bg-black/5 px-3 py-2.5 text-center">
									<div class="font-alagard text-lg text-neutral-900">Ledger</div>
									<div class="font-alagard text-[10px] text-black/55">Full audit trail of pool changes</div>
								</div>
							</div>
						</div>
					</div>
				{/if}
			</div>
		</UIBanner>
	</div>
</main>
