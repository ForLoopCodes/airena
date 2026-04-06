<script lang="ts">
	import { enhance } from '$app/forms';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import UIInputField from '$lib/components/ui/UIInputField.svelte';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import type { PlacedSprite } from '$lib/game/types';
	import type { PageProps } from './$types.js';

	let displayName = $state('');
	let xUsername = $state('');
	let walletAddress = $state('');
	let profileSnapshot = $state('');

	let { data, form }: PageProps = $props();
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

	$effect(() => {
		const nextSnapshot = [
			data.profile?.display_name ?? '',
			data.profile?.x_username ?? '',
			data.wallet?.wallet_address ?? data.profile?.wallet_address ?? ''
		].join('|');
		if (nextSnapshot === profileSnapshot) return;
		profileSnapshot = nextSnapshot;
		displayName = data.profile?.display_name ?? '';
		xUsername = data.profile?.x_username ?? '';
		walletAddress = data.wallet?.wallet_address ?? data.profile?.wallet_address ?? '';
	});

	const wins = $derived(data.matchHistory.filter((match) => match.didWin === true).length);
	const losses = $derived(data.matchHistory.filter((match) => match.didWin === false).length);
	const draws = $derived(data.matchHistory.filter((match) => match.didWin === null).length);
	const totalMatches = $derived(data.matchHistory.length);
	const winRate = $derived(totalMatches > 0 ? Math.round((wins / totalMatches) * 100) : 0);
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
	const messageBannerWidth = $derived(isPhone ? 320 : 500);
	const messageBannerHeight = $derived(isPhone ? 120 : 100);
	const statusBannerHeight = $derived(isPhone ? 900 : isTablet ? 820 : 400);
	const recordBannerHeight = $derived(isPhone ? 1320 : isTablet ? 1220 : 620);
	const identityBannerHeight = $derived(isPhone ? 980 : isTablet ? 900 : 500);
	const replayButtonScale = $derived(isPhone ? 0.36 : 0.4);
	const replayButtonWidth = $derived(isPhone ? 118 : 140);
	const replayButtonHeight = $derived(isPhone ? 40 : 44);
	const saveButtonScale = $derived(isPhone ? 0.4 : 0.45);
	const saveButtonWidth = $derived(isPhone ? 152 : 170);
	const saveButtonHeight = $derived(isPhone ? 42 : 46);
	const identityInputWidth = $derived(isPhone ? 300 : 420);

	function resultLabel(didWin: boolean | null): string {
		if (didWin === true) return 'VICTORY';
		if (didWin === false) return 'DEFEAT';
		return 'DRAW';
	}

	function resultTagClass(didWin: boolean | null): string {
		if (didWin === true) return 'border-emerald-700/30 bg-emerald-500/20 text-emerald-900';
		if (didWin === false) return 'border-rose-700/30 bg-rose-500/20 text-rose-900';
		return 'border-amber-700/30 bg-amber-500/20 text-amber-900';
	}

	function formatWinCondition(winCondition: string | null): string {
		if (!winCondition) return 'unknown';
		if (winCondition === 'tower_destroyed') return 'tower destroyed';
		if (winCondition === 'timeout_tower_hp') return 'timeout tower hp';
		if (winCondition === 'timeout_unit_hp') return 'timeout unit hp';
		if (winCondition === 'forfeit') return 'forfeit';
		return winCondition;
	}
</script>

<svelte:head>
	<title>AIRENA — Profile</title>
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
			<div>
				<h1 class={`font-alagard drop-shadow ${headingSize}`}>PROFILE</h1>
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

		{#if form?.message}
			<div class="flex justify-center">
				<UIBanner width={messageBannerWidth} height={messageBannerHeight} scale={1.5}>
					<div
						class="flex h-full items-center justify-center px-8 text-center font-alagard {form.success
							? 'text-green-700'
							: 'text-red-700'}"
					>
						{form.message}
					</div>
				</UIBanner>
			</div>
		{/if}

		<UIBanner class="w-full" height={statusBannerHeight} scale={2} minHeight={750}>
			<div class="h-full px-8 pt-10 pb-8 font-alagard text-black">
				<h2 class="font-alagard text-2xl">Kingdom Status</h2>
				<div class="mt-4 grid gap-4 md:grid-cols-2">
					<div class="rounded-lg bg-black/5 p-4 font-alagard">
						<div class="text-[10px] text-black/50">KINGDOM</div>
						<div class="mt-1 text-2xl text-neutral-900">
							{data.profile?.display_name ?? 'Unknown'}
						</div>
						<div class="mt-2 text-[10px] text-black/60">
							{data.profile?.email ?? 'N/A'}
						</div>
					</div>
					<div class="rounded-lg bg-black/5 p-4">
						<div class="text-[10px] text-black/50">ACCOUNT FACTS</div>
						<div class="mt-2 space-y-1 text-[11px] text-black/70">
							<div>Provider: {data.profile?.auth_provider ?? 'email'}</div>
							<div>Referral: {data.profile?.referral_code ?? 'N/A'}</div>
						</div>
					</div>
				</div>
			</div>
		</UIBanner>

		<UIBanner class="w-full" height={recordBannerHeight} scale={2} minHeight={750} flipped={true}>
			<div class="flex h-full flex-col px-8 pt-10 pb-8 text-black">
				<div class="flex items-center justify-between gap-4">
					<h2 class="font-alagard text-2xl">Battle Record</h2>
					<div class="font-alagard text-[11px] text-black/55">
						Last {Math.min(totalMatches, 30)} matches
					</div>
				</div>

				<div class="mt-4 flex flex-wrap gap-3">
					<div class="rounded-lg bg-black/5 px-3 py-2 text-center">
						<div class="text-[10px] text-black/50">WIN RATE</div>
						<div class="font-alagard text-lg text-emerald-700">{winRate}%</div>
					</div>
					<div class="rounded-lg bg-black/5 px-3 py-2 text-center">
						<div class="text-[10px] text-black/50">W-L-D</div>
						<div class="font-alagard text-lg text-slate-900">{wins}-{losses}-{draws}</div>
					</div>
				</div>

				<div class="mt-4 flex-1 overflow-y-auto pr-1">
					{#if data.matchHistory.length === 0}
						<div
							class="rounded-lg bg-black/5 px-4 py-3 text-center font-alagard text-sm text-black/50"
						>
							No finished matches yet.
						</div>
					{:else}
						<div class="flex flex-col gap-3">
							{#each data.matchHistory as match (match.id)}
								<div class="rounded-xl bg-black/5 p-3">
									<div class="flex flex-wrap items-start justify-between gap-3">
										<div class="min-w-45 flex-1">
											<div
												class="inline-flex rounded border px-2 py-1 font-alagard text-[10px] {resultTagClass(
													match.didWin
												)}"
											>
												{resultLabel(match.didWin)}
											</div>
											<div class="mt-2 font-alagard text-sm text-neutral-900">
												vs {match.opponentName}
											</div>
											<div class="text-[10px] text-black/60">
												{new Date(match.finishedAt).toLocaleString()} • {formatWinCondition(
													match.winCondition
												)}
											</div>
											{#if match.totalRounds}
												<div class="text-[10px] text-black/50">
													{match.totalRounds} rounds • eff A {match.efficiencyA?.toFixed(0) ?? '0'}
													• eff B {match.efficiencyB?.toFixed(0) ?? '0'}
												</div>
											{/if}
										</div>
										<a href={match.replayUrl} class="inline-flex shrink-0">
											<UIButton
												variant="big"
												color="blue"
												scale={replayButtonScale}
												width={replayButtonWidth}
												height={replayButtonHeight}
											>
												<span class="font-alagard text-[9px] text-white drop-shadow"
													>WATCH REPLAY</span
												>
											</UIButton>
										</a>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		</UIBanner>

		<UIBanner
			class="w-full"
			height={identityBannerHeight}
			scale={2}
			minHeight={750}
			flipped={false}
		>
			<div class="h-full px-8 pt-10 pb-8 text-black">
				<h2 class="font-alagard text-2xl">Identity</h2>
				<form method="POST" action="?/updateProfile" use:enhance class="mt-4 flex h-55 flex-col">
					<div class="space-y-3">
						<UIInputField
							name="displayName"
							bind:value={displayName}
							placeholder="Display Name"
							required
							width={identityInputWidth}
							scale={1.2}
						/>
						<UIInputField
							name="xUsername"
							bind:value={xUsername}
							placeholder="X Username (optional)"
							width={identityInputWidth}
							scale={1.2}
						/>
					</div>
					<div class="mt-auto inline-flex">
						<UIButton
							variant="big"
							color="blue"
							scale={saveButtonScale}
							width={saveButtonWidth}
							height={saveButtonHeight}
							type="submit"
						>
							<span class="font-alagard text-[10px] text-white drop-shadow">SAVE PROFILE</span>
						</UIButton>
					</div>
				</form>
			</div>
		</UIBanner>
	</div>
</main>
