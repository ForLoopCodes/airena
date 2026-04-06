<script lang="ts">
	// Shared builds gallery page with filter tabs and voting
	// Browse public builds, friend builds, or manage own builds

	import { goto, invalidateAll } from '$app/navigation';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import BuildCard from '$lib/components/BuildCard.svelte';
	import type { PageProps } from './$types.js';
	import type { SharedBuild } from '$lib/server/builds.js';

	let { data }: PageProps = $props();

	let filter = $derived(data.filter);

	async function handleVote(buildId: string, voteType: 1 | -1 | 0) {
		await fetch(`/api/builds/${buildId}/vote`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ voteType })
		});
		await invalidateAll();
	}

	async function handleCopy(build: SharedBuild) {
		const res = await fetch('/api/loadouts', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				name: `Copy of ${build.title}`,
				model: build.model,
				units: build.units
			})
		});
		if (res.ok) goto('/loadouts');
	}

	function changeFilter(newFilter: 'public' | 'friends' | 'mine') {
		goto(`/builds?filter=${newFilter}`, { replaceState: true });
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
	const galleryBannerHeight = $derived(isPhone ? 1120 : isTablet ? 920 : 760);
	const tabScale = $derived(isPhone ? 0.5 : 0.6);
	const tabWidth = $derived(isPhone ? 120 : 150);
	const tabHeight = $derived(isPhone ? 44 : 50);
</script>

<svelte:head>
	<title>AIRENA - Shared Builds</title>
</svelte:head>

<div class="fixed inset-0 bg-slate-900"></div>
<div class="fixed inset-0 z-0 bg-black/60 backdrop-blur-sm"></div>

<main class="relative z-10 min-h-screen px-4 py-8 text-white">
	<div class="mx-auto mt-20 flex w-full max-w-5xl flex-col gap-8">
		<div class="flex flex-wrap items-center justify-between gap-4">
			<h1 class={`font-alagard drop-shadow ${headingSize}`}>BUILD GALLERY</h1>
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

		<UIBanner class="w-full" height={galleryBannerHeight} scale={2} minHeight={750}>
			<div class="flex h-full flex-col pt-12 pb-8 text-black">
				<div class="flex flex-wrap gap-2 pb-4">
					<UIButton
						scale={tabScale}
						color={filter === 'public' ? 'blue' : undefined}
						width={tabWidth}
						height={tabHeight}
						onclick={() => changeFilter('public')}
					>
						<span class="font-alagard text-xs text-white">PUBLIC</span>
					</UIButton>
					{#if data.user}
						<UIButton
							scale={tabScale}
							color={filter === 'friends' ? 'blue' : undefined}
							width={tabWidth}
							height={tabHeight}
							onclick={() => changeFilter('friends')}
						>
							<span class="font-alagard text-xs text-white">FRIENDS</span>
						</UIButton>
						<UIButton
							scale={tabScale}
							color={filter === 'mine' ? 'blue' : undefined}
							width={tabWidth}
							height={tabHeight}
							onclick={() => changeFilter('mine')}
						>
							<span class="font-alagard text-xs text-white">MY BUILDS</span>
						</UIButton>
					{/if}
				</div>

				<div class="mt-4 flex-1 overflow-y-auto">
					{#if data.builds.length === 0}
						<p class="text-center font-alagard text-sm text-black/40">No builds found</p>
					{:else}
						<div class="grid gap-4 md:grid-cols-2">
							{#each data.builds as build (build.id)}
								<BuildCard
									{build}
									canVote={!!data.user && build.ownerId !== data.user.id}
									onvote={handleVote}
									oncopy={handleCopy}
								/>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		</UIBanner>
	</div>
</main>
