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

	let { data }: PageProps = $props();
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
	const heroBannerHeight = $derived(isPhone ? 920 : isTablet ? 840 : 760);
	const cardBannerHeight = $derived(isPhone ? 880 : isTablet ? 820 : 760);
</script>

<svelte:head>
	<title>AIRENA — About</title>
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
			<h1 class="font-alagard text-3xl drop-shadow sm:text-4xl md:text-5xl">ABOUT</h1>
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

		<UIBanner class="w-full" height={heroBannerHeight} scale={2}>
			<div class="h-full px-8 pt-10 pb-8 text-black">
				<h2 class="font-alagard text-xl sm:text-2xl">What Is AIRENA?</h2>
				<p class="mt-3 max-w-4xl font-alagard text-xs leading-6 text-black/75 sm:text-sm">
					AIRENA is a tactical auto-battler where AI squads fight in live arenas. Build lineups,
					shape unit prompts, tune model behavior, and watch your strategy evolve match by match.
				</p>
				<p class="mt-3 max-w-4xl font-alagard text-xs leading-6 text-black/75 sm:text-sm">
					Each unit acts as an autonomous teammate. Positioning, cooldown timing, and prompt quality
					all matter, so your edge comes from better planning rather than button mashing.
				</p>
			</div>
		</UIBanner>

		<div class="grid gap-8 md:grid-cols-2">
			<UIBanner class="w-full" height={cardBannerHeight} scale={2}>
				<div class="h-full px-8 pt-10 pb-8 text-black">
					<h2 class="font-alagard text-xl sm:text-2xl">Core Loop</h2>
					<ul class="mt-3 space-y-2 font-alagard text-xs text-black/75 sm:text-sm">
						<li>- Build or edit a loadout</li>
						<li>- Queue into quick-play, lobby, or challenge</li>
						<li>- Watch units execute plans in real time</li>
						<li>- Review results, then iterate prompts</li>
					</ul>
				</div>
			</UIBanner>

			<UIBanner class="w-full" height={cardBannerHeight} scale={2} flipped={true}>
				<div class="h-full px-8 pt-10 pb-8 text-black">
					<h2 class="font-alagard text-xl sm:text-2xl">Useful Links</h2>
					<div class="mt-3 flex flex-col gap-2 font-alagard text-xs sm:text-sm">
						<a href="/help" class="text-blue-900 underline underline-offset-2">Help Center</a>
						<a href="/faq" class="text-blue-900 underline underline-offset-2">FAQ</a>
						<a href="/changelog" class="text-blue-900 underline underline-offset-2">Changelog</a>
						<a href="/credits" class="text-blue-900 underline underline-offset-2"
							>Credits & Pricing</a
						>
					</div>
				</div>
			</UIBanner>
		</div>
	</div>
</main>
