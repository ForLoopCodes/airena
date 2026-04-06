<script lang="ts">
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import UIInputField from '$lib/components/ui/UIInputField.svelte';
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

	let helpQuery = $state('');
	let assistantReply = $state('Ask about credits, loadouts, matchmaking, social, or API setup.');
	let assistantError = $state<string | null>(null);
	let asking = $state(false);
	let assistantModel = $state<string | null>(null);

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
	const heroBannerHeight = $derived(isPhone ? 980 : isTablet ? 880 : 700);
	const inputWidth = $derived(isPhone ? 300 : isTablet ? 500 : 600);
	const askButtonScale = $derived(isPhone ? 0.42 : 0.45);
	const askButtonWidth = $derived(isPhone ? 150 : 164);
	const askButtonHeight = $derived(isPhone ? 44 : 46);
	const cardBannerHeight = $derived(isPhone ? 620 : isTablet ? 520 : 400);

	async function askAssistant() {
		const query = helpQuery.trim();
		if (!query) {
			assistantError = 'Type a question first.';
			return;
		}

		asking = true;
		assistantError = null;

		try {
			const response = await fetch('/api/help/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ query })
			});
			const payload = (await response.json().catch(() => null)) as {
				reply?: string;
				error?: string;
				model?: string;
			} | null;

			if (!response.ok || payload?.error || !payload?.reply) {
				throw new Error(payload?.error ?? 'Assistant request failed');
			}

			assistantReply = payload.reply;
			assistantModel = payload.model ?? null;
		} catch (error) {
			assistantError = error instanceof Error ? error.message : 'Assistant request failed';
		} finally {
			asking = false;
		}
	}
</script>

<svelte:head>
	<title>AIRENA — Help</title>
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
			<h1 class="font-alagard text-3xl drop-shadow sm:text-4xl md:text-5xl">HELP</h1>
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
			<div class="flex h-full flex-col px-8 pt-10 pb-8 text-black">
				<div class="flex items-center justify-between gap-4">
					<h2 class="font-alagard text-xl sm:text-2xl">AIRENA Assistant</h2>
					<span class="font-alagard text-[10px] text-black/60">Nemotron assistant</span>
				</div>
				<form
					onsubmit={(event) => {
						event.preventDefault();
						void askAssistant();
					}}
					class="mt-4 flex flex-wrap items-center gap-3"
				>
					<UIInputField
						bind:value={helpQuery}
						width={inputWidth}
						scale={1}
						placeholder="Ask for help"
					/>
					<UIButton
						variant="big"
						color="blue"
						scale={askButtonScale}
						width={askButtonWidth}
						height={askButtonHeight}
						type="submit"
						disabled={asking}
					>
						<span class="font-alagard text-[9px] text-white sm:text-[10px]"
							>{asking ? 'ASKING...' : 'ASK'}</span
						>
					</UIButton>
				</form>
				{#if assistantError}
					<p class="mt-2 font-alagard text-xs text-rose-700">{assistantError}</p>
				{/if}
				<div class="mt-4 rounded-lg bg-black/5 p-4 font-alagard text-sm leading-6 text-black/75">
					{assistantReply}
				</div>
				{#if assistantModel}
					<p class="mt-2 font-alagard text-[10px] text-black/55">Model: {assistantModel}</p>
				{/if}
			</div>
		</UIBanner>

		<div class="grid gap-8 md:grid-cols-2">
			<UIBanner class="w-full" height={cardBannerHeight} scale={2}>
				<div class="h-full px-8 pt-10 pb-8 text-black">
					<h2 class="font-alagard text-xl sm:text-2xl">Common Tasks</h2>
					<ul class="mt-3 space-y-2 font-alagard text-xs text-black/75 sm:text-sm">
						<li>- Connect wallet on Credits page</li>
						<li>- Edit squads from Loadouts</li>
						<li>- Send match requests in Social Hub</li>
						<li>- Watch past games from Profile</li>
					</ul>
				</div>
			</UIBanner>

			<UIBanner class="w-full" height={cardBannerHeight} scale={2} flipped={true}>
				<div class="h-full px-8 pt-10 pb-8 text-black">
					<h2 class="font-alagard text-xl sm:text-2xl">More Info</h2>
					<div class="mt-3 flex flex-col gap-2 font-alagard text-xs sm:text-sm">
						<a href="/faq" class="text-blue-900 underline underline-offset-2">Read FAQ</a>
						<a href="/changelog" class="text-blue-900 underline underline-offset-2">See Changelog</a
						>
						<a href="/about" class="text-blue-900 underline underline-offset-2">About AIRENA</a>
					</div>
				</div>
			</UIBanner>
		</div>
	</div>
</main>
