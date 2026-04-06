<script lang="ts">
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import type { PlacedSprite } from '$lib/game/types';
	import type { PageProps } from './$types.js';

	type ChangelogEntry = {
		version: string;
		date: string;
		highlights: string[];
	};

	let { data }: PageProps = $props();
	const matchState = createMatchState();
	const controller = createAnimationController(matchState);
	const demoScene = $derived(buildSceneFromMapState(data.map, data.seed));

	const entries: readonly ChangelogEntry[] = [
		{
			version: 'v1.3.2',
			date: '2026-03-23',
			highlights: [
				'Launched About, Help, FAQ, and Changelog pages with unified in-client presentation.',
				'Upgraded Help assistant to server-backed Nemotron responses with request validation.',
				'Moved home-page utility links below primary content for clearer navigation hierarchy.',
				'Improved release-note readability with version grouping and fuller audit trail format.'
			]
		},
		{
			version: 'v1.2.0',
			date: '2026-03-22',
			highlights: [
				'Expanded profile with recent battle outcomes, result tags, and replay shortcuts.',
				'Added social challenge updates and friend-request action paths with faster invalidation.',
				'Standardized background tint and blur treatment across profile, social, and credits routes.'
			]
		},
		{
			version: 'v1.0.0',
			date: '2026-03-20',
			highlights: [
				'Released baseline public arena experience with queueing, lobby creation, and spectating.',
				'Introduced credit economy and model cost visibility for predictable match usage.',
				'Published first stable gameplay loop for loadouts, prompts, and round-by-round resolution.'
			]
		},
		{
			version: 'v0.9.4',
			date: '2026-03-18',
			highlights: [
				'Added Solana wallet-based credit purchasing with escrow verification protections.',
				'Recorded transaction history and post-purchase balance snapshots for account auditing.',
				'Enabled affiliate referral stats with qualified conversion tracking.'
			]
		},
		{
			version: 'v0.8.1',
			date: '2026-03-15',
			highlights: [
				'Introduced social buckets for followers, following, and friends state views.',
				'Added watch/challenge controls tied to active-match detection.',
				'Improved error handling for request actions and challenge send flow.'
			]
		},
		{
			version: 'v0.7.0',
			date: '2026-03-12',
			highlights: [
				'Implemented loadout persistence with per-unit prompts, model selection, and reasoning effort.',
				'Added quick-play and custom lobby endpoints with redirect-safe joining behavior.',
				'Introduced replay scaffolding and event stream serialization.'
			]
		},
		{
			version: 'v0.5.3',
			date: '2026-03-08',
			highlights: [
				'Shipped initial SvelteKit shell, auth guards, and server-side data loading contracts.',
				'Integrated OpenRouter-backed turn resolution with timeout and parser fallbacks.',
				'Added internal telemetry fields for response timings and token usage.'
			]
		}
	];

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
	const backButtonScale = $derived(isPhone ? 0.42 : 0.45);
	const backButtonWidth = $derived(isPhone ? 148 : 170);
	const backButtonHeight = $derived(isPhone ? 44 : 48);
	const changelogBannerHeight = $derived(isPhone ? 1120 : isTablet ? 1040 : 960);
</script>

<svelte:head>
	<title>AIRENA — Changelog</title>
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
			<h1 class="font-alagard text-3xl drop-shadow sm:text-4xl md:text-5xl">CHANGELOG</h1>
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

		<UIBanner class="w-full" height={changelogBannerHeight} scale={2}>
			<div class="h-full overflow-y-auto px-8 pt-10 pb-8 text-black">
				<h2 class="font-alagard text-xl sm:text-2xl">Release Notes</h2>
				<div class="mt-4 flex flex-col gap-4">
					{#each entries as entry (entry.version)}
						<div class="rounded-xl bg-black/5 p-4">
							<div class="flex items-center justify-between gap-3">
								<h3 class="font-alagard text-lg text-neutral-900 sm:text-xl">{entry.version}</h3>
								<span class="font-alagard text-[10px] text-black/60">{entry.date}</span>
							</div>
							<ul class="mt-2 space-y-1 font-alagard text-xs leading-6 text-black/75 sm:text-sm">
								{#each entry.highlights as note (note)}
									<li>- {note}</li>
								{/each}
							</ul>
						</div>
					{/each}
				</div>
			</div>
		</UIBanner>
	</div>
</main>
