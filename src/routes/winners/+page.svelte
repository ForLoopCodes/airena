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

	type WinnerRow = {
		rank: number;
		userId: string;
		displayName: string;
		wins: number;
		rating: number;
	};

	type WeeklyWinnersRow = {
		weekNumber: number;
		label: string;
		winners: WinnerRow[];
	};

	type WinnersPageData = {
		map: Parameters<typeof buildSceneFromMapState>[0];
		seed: number;
		monthLabel: string;
		monthlyTopWinners: WinnerRow[];
		weeklyTopWinners: WeeklyWinnersRow[];
		prizePoolSol: number;
		nextPayoutIso: string;
	};

	let { data }: { data: WinnersPageData } = $props();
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

	const monthlyTopWinners = $derived(data.monthlyTopWinners as WinnerRow[]);
	const weeklyTopWinners = $derived(data.weeklyTopWinners as WeeklyWinnersRow[]);

	let nowMs = $state(Date.now());

	$effect(() => {
		const interval = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		return () => clearInterval(interval);
	});

	const payoutTarget = $derived(new Date(data.nextPayoutIso).getTime());
	const remaining = $derived(Math.max(0, payoutTarget - nowMs));
	const countdownDays = $derived(Math.floor(remaining / 86_400_000));
	const countdownHours = $derived(Math.floor((remaining % 86_400_000) / 3_600_000));
	const countdownMinutes = $derived(Math.floor((remaining % 3_600_000) / 60_000));
	const countdownSeconds = $derived(Math.floor((remaining % 60_000) / 1000));

	function rankLabel(rank: number): string {
		if (rank === 1) return '1ST';
		if (rank === 2) return '2ND';
		if (rank === 3) return '3RD';
		return `${rank}TH`;
	}

	function rankTextColor(rank: number): string {
		if (rank === 1) return 'text-amber-700';
		if (rank === 2) return 'text-slate-600';
		if (rank === 3) return 'text-orange-700';
		return 'text-black/70';
	}

	function formatSol(value: number): string {
		return `${value.toFixed(4)} SOL`;
	}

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
	const primaryBannerHeight = $derived(isPhone ? 980 : isTablet ? 860 : 520);
	const secondaryBannerHeight = $derived(isPhone ? 1320 : isTablet ? 1180 : 980);
</script>

<svelte:head>
	<title>AIRENA — Winners</title>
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
	<div class="mx-auto mt-20 flex w-full max-w-6xl flex-col gap-8">
		<div class="flex flex-wrap items-center justify-between gap-4">
			<div>
				<h1 class={`font-alagard drop-shadow ${headingSize}`}>VENUS OF TOP WINNERS</h1>
			</div>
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

		<UIBanner class="w-full" height={primaryBannerHeight} scale={2} minHeight={750}>
			<div class="h-full px-8 pt-10 pb-8 text-black">
				<div class="flex flex-wrap items-start justify-between gap-6">
					<div class="min-w-[18rem] flex-1">
						<h2 class="font-alagard text-2xl">Monthly Top Winners</h2>
						<p class="mt-1 font-alagard text-xs text-black/55">Current month standings (ranked matches)</p>
						<div class="mt-4 flex flex-col gap-3">
							{#if monthlyTopWinners.length === 0}
								<div class="rounded-xl bg-black/5 px-4 py-3 font-alagard text-sm text-black/55">
									No finished ranked matches this month yet.
								</div>
							{:else}
								{#each monthlyTopWinners as winner (winner.userId)}
									<div class="rounded-xl bg-black/5 px-4 py-3">
										<div class="flex items-center justify-between gap-3">
											<div>
												<div class="font-alagard text-sm {rankTextColor(winner.rank)}">
													{rankLabel(winner.rank)} PLACE
												</div>
												<div class="font-alagard text-xl text-neutral-900">
													{winner.displayName}
												</div>
											</div>
											<div class="text-right">
												<div class="font-alagard text-sm text-neutral-900">{winner.rating}</div>
												<div class="font-alagard text-[10px] text-black/55">{winner.wins} wins</div>
											</div>
										</div>
									</div>
								{/each}
							{/if}
						</div>
					</div>

					<div class="w-full max-w-[22rem] rounded-xl bg-black/5 p-4">
						<h3 class="font-alagard text-lg">Weekly Prize Pool</h3>
						<p class="mt-1 font-alagard text-[10px] text-black/55">
							Funded by 50% of ranked match fees
						</p>
						<div class="mt-3 rounded-lg bg-black/5 px-3 py-2">
							<div class="font-alagard text-[10px] text-black/55">CURRENT POOL</div>
							<div class="font-alagard text-lg text-neutral-900">{formatSol(data.prizePoolSol)}</div>
						</div>
						<div class="mt-3 rounded-lg bg-black/5 px-3 py-2">
							<div class="font-alagard text-[10px] text-black/55">NEXT PAYOUT IN</div>
							{#if remaining === 0}
								<div class="font-alagard text-lg text-neutral-900">PAYOUT PROCESSING</div>
							{:else}
								<div class="font-alagard text-lg text-neutral-900">
									{countdownDays}d {countdownHours}h {countdownMinutes}m {countdownSeconds}s
								</div>
							{/if}
						</div>
						<div class="mt-3 flex flex-col gap-2">
							<div class="rounded-lg bg-black/5 px-3 py-2">
								<div class="font-alagard text-[10px] text-black/55">1ST PLACE</div>
								<div class="font-alagard text-sm text-neutral-900">60% of pool</div>
							</div>
							<div class="rounded-lg bg-black/5 px-3 py-2">
								<div class="font-alagard text-[10px] text-black/55">2ND PLACE</div>
								<div class="font-alagard text-sm text-neutral-900">30% of pool</div>
							</div>
							<div class="rounded-lg bg-black/5 px-3 py-2">
								<div class="font-alagard text-[10px] text-black/55">3RD PLACE</div>
								<div class="font-alagard text-sm text-neutral-900">10% of pool</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</UIBanner>

		<UIBanner
			class="w-full"
			height={secondaryBannerHeight}
			scale={2}
			minHeight={750}
			flipped={true}
		>
			<div class="h-full overflow-y-auto px-8 pt-10 pb-8 text-black">
				<div class="flex flex-wrap items-start justify-between gap-4">
					<div>
						<h2 class="font-alagard text-2xl">Weekly Top Winners</h2>
						<p class="mt-1 font-alagard text-xs text-black/55">Every week in {data.monthLabel}</p>
					</div>
				</div>

				<div class="mt-4 grid gap-3 md:grid-cols-2">
					{#each weeklyTopWinners as week (week.weekNumber)}
						<div class="rounded-xl bg-black/5 p-4">
							<div class="flex items-start justify-between gap-3">
								<div>
									<h3 class="font-alagard text-lg text-neutral-900">Week {week.weekNumber}</h3>
									<p class="font-alagard text-[10px] text-black/55">{week.label}</p>
								</div>
							</div>
							<div class="mt-3 flex flex-col gap-2">
								{#if week.winners.length === 0}
									<div class="rounded-lg bg-black/5 px-3 py-2 font-alagard text-xs text-black/55">
										No winners yet this week.
									</div>
								{:else}
									{#each week.winners as winner (winner.userId)}
										<div class="rounded-lg bg-black/5 px-3 py-2">
											<div class="flex items-center justify-between gap-2">
												<div class="font-alagard text-[10px] {rankTextColor(winner.rank)}">
													{rankLabel(winner.rank)}
												</div>
												<div class="flex-1 truncate font-alagard text-sm text-neutral-900">
													{winner.displayName}
												</div>
												<div class="text-right">
													<div class="font-alagard text-[10px] text-black/80">{winner.rating}</div>
													<div class="font-alagard text-[9px] text-black/50">{winner.wins}W</div>
												</div>
											</div>
										</div>
									{/each}
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</div>
		</UIBanner>
	</div>
</main>
