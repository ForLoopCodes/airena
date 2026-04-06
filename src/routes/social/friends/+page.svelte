<script lang="ts">
	// Social hub page with followers, following, and friends tabs
	// Shows user lists with watch/challenge buttons and friend management

	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import UIInputField from '$lib/components/ui/UIInputField.svelte';
	import { supabase } from '$lib/supabaseClient';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types.js';
	import type { PlacedSprite } from '$lib/game/types';

	let { data, form }: PageProps = $props();
	const matchState = createMatchState();
	const controller = createAnimationController(matchState);
	const demoScene = $derived(buildSceneFromMapState(data.map, data.seed));

	let searchUsername = $state('');
	let tab = $state<'followers' | 'following' | 'friends'>('followers');
	let pendingChallenges = $state<Set<string>>(new Set());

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

	async function sendChallenge(targetUserId: string) {
		if (pendingChallenges.has(targetUserId)) return;
		pendingChallenges = new Set([...pendingChallenges, targetUserId]);

		try {
			const res = await fetch('/api/challenges', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ challengedId: targetUserId })
			});
			if (res.ok) await invalidateAll();
		} catch (err) {
			console.error('Challenge failed:', err);
		} finally {
			setTimeout(() => {
				pendingChallenges = new Set([...pendingChallenges].filter((id) => id !== targetUserId));
			}, 60000);
		}
	}

	async function acceptChallenge(challengeId: string) {
		const res = await fetch(`/api/challenges/${challengeId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'accept' })
		});
		const json = (await res.json()) as { matchId?: string };
		if (json.matchId) goto(`/match/${json.matchId}`);
		else await invalidateAll();
	}

	async function declineChallenge(challengeId: string) {
		await fetch(`/api/challenges/${challengeId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'decline' })
		});
		await invalidateAll();
	}

	async function cancelChallenge(challengeId: string) {
		await fetch(`/api/challenges/${challengeId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'cancel' })
		});
		await invalidateAll();
	}

	onMount(() => {
		const userId = data.user?.id;
		if (!userId) return;

		const channel = supabase
			.channel(`social-live-${userId}`)
			.on(
				'postgres_changes',
				{ event: '*', schema: 'public', table: 'matches' },
				() => void invalidateAll()
			)
			.on(
				'postgres_changes',
				{ event: '*', schema: 'public', table: 'friend_requests' },
				() => void invalidateAll()
			)
			.on(
				'postgres_changes',
				{ event: '*', schema: 'public', table: 'match_challenges' },
				() => void invalidateAll()
			)
			.subscribe();

		return () => void supabase.removeChannel(channel);
	});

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
	const searchInputWidth = $derived(isPhone ? 220 : isTablet ? 480 : 740);
	const searchButtonScale = $derived(isPhone ? 0.78 : 1);
	const searchButtonWidth = $derived(isPhone ? 150 : 180);
	const searchButtonHeight = $derived(isPhone ? 54 : 65);
	const mainListBannerHeight = $derived(isPhone ? 1220 : isTablet ? 980 : 500);
	const requestsBannerHeight = $derived(isPhone ? 900 : isTablet ? 760 : 500);
	const challengesBannerHeight = $derived(isPhone ? 980 : isTablet ? 760 : 500);
	const tabButtonScale = $derived(isPhone ? 0.5 : 0.6);
	const tabButtonWidth = $derived(isPhone ? 120 : 150);
	const tabButtonHeight = $derived(isPhone ? 44 : 50);
	const rowButtonScale = $derived(isPhone ? 0.34 : 0.38);
	const rowButtonWidth = $derived(isPhone ? 104 : 120);
	const rowButtonHeight = $derived(isPhone ? 38 : 42);
</script>

<svelte:head>
	<title>AIRENA — Social Hub</title>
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
			<h1 class={`font-alagard drop-shadow ${headingSize}`}>SOCIAL HUB</h1>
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

		<div class="flex h-full items-center justify-center px-2 pt-2 text-black sm:px-8 sm:pt-5">
			<form
				method="POST"
				action="?/sendRequestByUsername"
				use:enhance={() => {
					return async ({ update }) => {
						await update({ reset: false });
						if (form?.success) searchUsername = '';
					};
				}}
				class="flex w-full flex-1 flex-wrap items-center justify-center gap-2 sm:gap-0"
			>
				<div class="flex min-w-0 flex-1 justify-center">
					<UIInputField
						name="username"
						bind:value={searchUsername}
						placeholder="Enter Kingdom Name"
						width={searchInputWidth}
						scale={1.2}
					/>
				</div>
				<div class="-mt-1 sm:-mt-1">
					<UIButton
						variant="big"
						color="blue"
						scale={searchButtonScale}
						width={searchButtonWidth}
						height={searchButtonHeight}
						type="submit"
					>
						<span class="font-alagard text-xs text-white sm:text-sm">SEND REQUEST</span>
					</UIButton>
				</div>
			</form>
		</div>

		{#if form?.message}
			<div class="mb-6 flex justify-center">
				<div
					class="flex h-full items-center justify-center px-8 text-center font-alagard {form.success
						? 'text-green-700'
						: 'text-red-700'}"
				>
					{form.message}
				</div>
			</div>
		{/if}

		<div class={`grid gap-8 ${isTablet ? '' : 'lg:grid-cols-[1fr_300px]'}`}>
			<div class={`flex flex-col gap-6 ${isTablet ? 'w-full' : ''}`}>
				<UIBanner class="w-full" height={mainListBannerHeight} scale={2} minHeight={750}>
					<div class="flex h-full flex-col pt-12 pb-8 text-black">
						<div class="flex flex-wrap gap-2 pb-4">
							<UIButton
								scale={tabButtonScale}
								color={tab === 'followers' ? 'blue' : undefined}
								width={tabButtonWidth}
								height={tabButtonHeight}
								onclick={() => (tab = 'followers')}
							>
								<span class="font-alagard text-xs text-white"
									>FOLLOWERS ({data.buckets.followers.length})</span
								>
							</UIButton>
							<UIButton
								scale={tabButtonScale}
								color={tab === 'following' ? 'blue' : undefined}
								width={tabButtonWidth}
								height={tabButtonHeight}
								onclick={() => (tab = 'following')}
							>
								<span class="font-alagard text-xs text-white"
									>FOLLOWING ({data.buckets.following.length})</span
								>
							</UIButton>
							<UIButton
								scale={tabButtonScale}
								color={tab === 'friends' ? 'blue' : undefined}
								width={tabButtonWidth}
								height={tabButtonHeight}
								onclick={() => (tab = 'friends')}
							>
								<span class="font-alagard text-xs text-white"
									>FRIENDS ({data.buckets.friends.length})</span
								>
							</UIButton>
						</div>

						<div class="mt-4 flex-1 overflow-y-auto">
							{#if tab === 'followers'}
								<div class="grid gap-3">
									{#if data.buckets.followers.length === 0}
										<p class="font-alagard text-sm text-black/40">No followers yet.</p>
									{:else}
										{#each data.buckets.followers as user (user.id)}
											{@const activeMatchId = data.activeMatchesByUser?.[user.id]}
											{@const hasPending = pendingChallenges.has(user.id)}
											<div class="rounded-xl bg-black/5 p-3">
												<div class="flex items-center justify-between gap-2">
													<div class="flex flex-col">
														<a
															href={`/social/${user.id}`}
															class="font-alagard text-sm text-neutral-900 hover:underline"
														>
															{user.displayName}
														</a>
														<div class="mt-1 line-clamp-1 text-[10px] text-black/60">
															{user.bio || 'No bio'}
														</div>
													</div>
													<div class="flex flex-wrap items-center gap-2 sm:gap-3">
														{#if activeMatchId}
															<a href={`/match/${activeMatchId}`} class="inline-flex">
																<UIButton
																	variant="big"
																	color="blue"
																	scale={rowButtonScale}
																	width={rowButtonWidth}
																	height={rowButtonHeight}
																>
																	<span class="font-alagard text-[9px] text-white">WATCH</span>
																</UIButton>
															</a>
														{:else}
															<UIButton
																variant="big"
																color={hasPending ? undefined : 'blue'}
																scale={rowButtonScale}
																width={rowButtonWidth}
																height={rowButtonHeight}
																onclick={() => sendChallenge(user.id)}
																disabled={hasPending}
															>
																<span class="font-alagard text-[9px] text-white">
																	{hasPending ? 'SENT' : 'CHALLENGE'}
																</span>
															</UIButton>
														{/if}
														<form method="POST" action="?/removeFriend" use:enhance>
															<input type="hidden" name="targetUserId" value={user.id} />
															<UIButton
																variant="big"
																color="red"
																scale={rowButtonScale}
																width={rowButtonWidth}
																height={rowButtonHeight}
																type="submit"
															>
																<span class="font-alagard text-[9px] text-white">REMOVE</span>
															</UIButton>
														</form>
													</div>
												</div>
											</div>
										{/each}
									{/if}
								</div>
							{:else if tab === 'following'}
								<div class="grid gap-3">
									{#if data.buckets.following.length === 0}
										<p class="font-alagard text-sm text-black/40">Not following anyone.</p>
									{:else}
										{#each data.buckets.following as user (user.id)}
											{@const activeMatchId = data.activeMatchesByUser?.[user.id]}
											{@const hasPending = pendingChallenges.has(user.id)}
											<div class="rounded-xl bg-black/5 p-3">
												<div class="flex items-center justify-between gap-2">
													<div class="flex flex-col">
														<a
															href={`/social/${user.id}`}
															class="font-alagard text-sm text-neutral-900 hover:underline"
														>
															{user.displayName}
														</a>
														<div class="mt-1 line-clamp-1 text-[10px] text-black/60">
															{user.bio || 'No bio'}
														</div>
													</div>
													<div class="flex flex-wrap items-center gap-2 sm:gap-3">
														{#if activeMatchId}
															<a href={`/match/${activeMatchId}`} class="inline-flex">
																<UIButton
																	variant="big"
																	color="blue"
																	scale={rowButtonScale}
																	width={rowButtonWidth}
																	height={rowButtonHeight}
																>
																	<span class="font-alagard text-[9px] text-white">WATCH</span>
																</UIButton>
															</a>
														{:else}
															<UIButton
																variant="big"
																color={hasPending ? undefined : 'blue'}
																scale={rowButtonScale}
																width={rowButtonWidth}
																height={rowButtonHeight}
																onclick={() => sendChallenge(user.id)}
																disabled={hasPending}
															>
																<span class="font-alagard text-[9px] text-white">
																	{hasPending ? 'SENT' : 'CHALLENGE'}
																</span>
															</UIButton>
														{/if}
														<form method="POST" action="?/unfollow" use:enhance>
															<input type="hidden" name="targetUserId" value={user.id} />
															<UIButton
																variant="big"
																color="red"
																scale={rowButtonScale}
																width={rowButtonWidth}
																height={rowButtonHeight}
																type="submit"
															>
																<span class="font-alagard text-[9px] text-white">UNFOLLOW</span>
															</UIButton>
														</form>
													</div>
												</div>
											</div>
										{/each}
									{/if}
								</div>
							{:else if tab === 'friends'}
								<div class="grid gap-3">
									{#if data.buckets.friends.length === 0}
										<p class="font-alagard text-sm text-black/40">No friends found.</p>
									{:else}
										{#each data.buckets.friends as user (user.id)}
											{@const activeMatchId = data.activeMatchesByUser?.[user.id]}
											{@const hasPending = pendingChallenges.has(user.id)}
											<div class="rounded-xl bg-black/5 p-3">
												<div class="flex items-center justify-between gap-2">
													<div class="flex flex-col">
														<a
															href={`/social/${user.id}`}
															class="font-alagard text-sm text-neutral-900 hover:underline"
														>
															{user.displayName}
														</a>
														<div class="mt-1 line-clamp-1 text-[10px] text-black/60">
															{user.bio || 'No bio'}
														</div>
													</div>
													<div class="flex flex-wrap items-center gap-2 sm:gap-3">
														{#if activeMatchId}
															<a href={`/match/${activeMatchId}`} class="inline-flex">
																<UIButton
																	variant="big"
																	color="blue"
																	scale={rowButtonScale}
																	width={rowButtonWidth}
																	height={rowButtonHeight}
																>
																	<span class="font-alagard text-[9px] text-white">WATCH</span>
																</UIButton>
															</a>
														{:else}
															<UIButton
																variant="big"
																color={hasPending ? undefined : 'blue'}
																scale={rowButtonScale}
																width={rowButtonWidth}
																height={rowButtonHeight}
																onclick={() => sendChallenge(user.id)}
																disabled={hasPending}
															>
																<span class="font-alagard text-[9px] text-white">
																	{hasPending ? 'SENT' : 'CHALLENGE'}
																</span>
															</UIButton>
														{/if}
														<form method="POST" action="?/removeFriend" use:enhance>
															<input type="hidden" name="targetUserId" value={user.id} />
															<UIButton
																variant="big"
																color="red"
																scale={rowButtonScale}
																width={rowButtonWidth}
																height={rowButtonHeight}
																type="submit"
															>
																<span class="font-alagard text-[9px] text-white">REMOVE</span>
															</UIButton>
														</form>
													</div>
												</div>
											</div>
										{/each}
									{/if}
								</div>
							{/if}
						</div>
					</div>
				</UIBanner>
			</div>

			<div class="flex flex-col gap-6">
				<UIBanner
					class="w-full"
					height={requestsBannerHeight}
					scale={2}
					minHeight={750}
					flipped={true}
				>
					<div class="flex h-full flex-col pt-12 pb-8 text-black">
						<h2 class="pb-2 font-alagard text-xl">REQUESTS</h2>
						<div class="flex-1 overflow-y-auto">
							{#if data.requests.incoming.length === 0}
								<p class="text-center font-alagard text-xs text-black/40">No pending requests</p>
							{:else}
								<div class="flex flex-col gap-4">
									{#each data.requests.incoming as req (req.id)}
										<div class="rounded-xl bg-black/5 p-2">
											<div class="font-alagard text-sm text-neutral-800">
												{req.requester.displayName}
											</div>
											<div class="flex justify-between gap-2">
												<form method="POST" action="?/respondRequest" use:enhance class="flex-1">
													<input type="hidden" name="requestId" value={req.id} />
													<input type="hidden" name="decision" value="accept" />
													<button
														type="submit"
														class="w-full cursor-pointer font-alagard text-[10px] text-green-800 uppercase transition-colors hover:text-green-600"
													>
														ACCEPT
													</button>
												</form>
												<form method="POST" action="?/respondRequest" use:enhance class="flex-1">
													<input type="hidden" name="requestId" value={req.id} />
													<input type="hidden" name="decision" value="decline" />
													<button
														type="submit"
														class="w-full cursor-pointer font-alagard text-[10px] text-red-800 uppercase transition-colors hover:text-red-600"
													>
														REJECT
													</button>
												</form>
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
					height={challengesBannerHeight}
					scale={2}
					minHeight={750}
					flipped={true}
				>
					<div class="flex h-full flex-col pt-12 pb-8 text-black">
						<h2 class="pb-2 font-alagard text-xl">CHALLENGES</h2>
						<div class="flex-1 overflow-y-auto">
							{#if data.challenges.incoming.length === 0 && data.challenges.outgoing.length === 0}
								<p class="text-center font-alagard text-xs text-black/40">No pending challenges</p>
							{:else}
								<div class="flex flex-col gap-2">
									{#each data.challenges.incoming as ch (ch.id)}
										<div class="rounded-xl bg-blue-100 p-2">
											<div class="font-alagard text-xs text-neutral-800">
												From: {ch.challengerName}
											</div>
											<div class="mt-1 flex justify-between gap-2">
												<button
													class="flex-1 cursor-pointer font-alagard text-[10px] text-green-800 uppercase hover:text-green-600"
													onclick={() => acceptChallenge(ch.id)}
												>
													ACCEPT
												</button>
												<button
													class="flex-1 cursor-pointer font-alagard text-[10px] text-red-800 uppercase hover:text-red-600"
													onclick={() => declineChallenge(ch.id)}
												>
													DECLINE
												</button>
											</div>
										</div>
									{/each}
									{#each data.challenges.outgoing as ch (ch.id)}
										<div class="rounded-xl bg-amber-100 p-2">
											<div class="font-alagard text-xs text-neutral-800">
												To: {ch.challengedName}
											</div>
											<button
												class="mt-1 w-full cursor-pointer font-alagard text-[10px] text-red-800 uppercase hover:text-red-600"
												onclick={() => cancelChallenge(ch.id)}
											>
												CANCEL
											</button>
										</div>
									{/each}
								</div>
							{/if}
						</div>
					</div>
				</UIBanner>
			</div>
		</div>
	</div>
</main>
