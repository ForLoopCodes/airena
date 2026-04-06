<script lang="ts">
	import { enhance } from '$app/forms';
	import AnimatedBackground from '$lib/components/AnimatedBackground.svelte';
	import type { PageProps } from './$types.js';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>AIRENA — Social Profile</title>
</svelte:head>

<AnimatedBackground />

<main class="relative min-h-screen px-4 py-8 text-white">
	<div class="mx-auto flex w-full max-w-4xl flex-col gap-6">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h1 class="font-alagard text-2xl sm:text-3xl">SOCIAL PROFILE</h1>
			<a
				href="/social/friends"
				class="font-alagard text-xs text-indigo-300 hover:underline sm:text-sm">Social Hub</a
			>
		</div>

		{#if form?.message}
			<div class="rounded bg-red-900/50 px-4 py-2 text-sm text-red-300">{form.message}</div>
		{/if}

		<section class="rounded border border-white/10 bg-black/40 p-4">
			<div class="flex flex-wrap items-start justify-between gap-4">
				<div>
					<h2 class="font-alagard text-xl sm:text-2xl">{data.profileView.profile.displayName}</h2>
					<p class="mt-1 font-mono text-xs text-white/60">User ID: {data.profileView.profile.id}</p>
					<p class="mt-3 max-w-2xl text-sm text-white/80">
						{data.profileView.profile.bio || 'No bio yet.'}
					</p>
				</div>

				{#if !data.profileView.isSelf}
					<div class="flex w-full max-w-sm flex-col gap-2 sm:w-auto">
						{#if data.profileView.relationship?.isFollowing}
							<form method="POST" action="?/unfollow" use:enhance>
								<button
									type="submit"
									class="w-full rounded bg-gray-700 px-4 py-2 font-alagard text-xs hover:bg-gray-600 sm:w-auto"
								>
									UNFOLLOW
								</button>
							</form>
						{:else}
							<form method="POST" action="?/follow" use:enhance>
								<button
									type="submit"
									class="w-full rounded bg-cyan-700 px-4 py-2 font-alagard text-xs hover:bg-cyan-600 sm:w-auto"
								>
									FOLLOW
								</button>
							</form>
						{/if}

						{#if data.profileView.relationship?.friendStatus === 'accepted'}
							<div
								class="rounded border border-green-500/40 bg-green-500/20 px-3 py-1 font-alagard text-xs text-green-300"
							>
								FRIENDS
							</div>
						{:else if data.profileView.relationship?.friendStatus === 'pending'}
							<div
								class="rounded border border-yellow-500/40 bg-yellow-500/20 px-3 py-1 font-alagard text-xs text-yellow-300"
							>
								REQUEST PENDING
							</div>
						{:else}
							<form
								method="POST"
								action="?/sendFriendRequest"
								use:enhance
								class="flex w-full flex-col gap-2"
							>
								<input
									name="message"
									placeholder="Optional note"
									class="w-full rounded bg-gray-900 px-3 py-2 text-xs"
								/>
								<button
									type="submit"
									class="w-full rounded bg-indigo-700 px-4 py-2 font-alagard text-xs hover:bg-indigo-600 sm:w-auto"
								>
									SEND FRIEND REQUEST
								</button>
							</form>
						{/if}
					</div>
				{/if}
			</div>
		</section>

		<section class="grid gap-4 sm:grid-cols-3">
			<div class="rounded border border-white/10 bg-black/40 p-4">
				<div class="text-xs text-white/60">Followers</div>
				<div class="mt-2 font-alagard text-2xl text-cyan-300">
					{data.profileView.stats.followers}
				</div>
			</div>
			<div class="rounded border border-white/10 bg-black/40 p-4">
				<div class="text-xs text-white/60">Following</div>
				<div class="mt-2 font-alagard text-2xl text-cyan-300">
					{data.profileView.stats.following}
				</div>
			</div>
			<div class="rounded border border-white/10 bg-black/40 p-4">
				<div class="text-xs text-white/60">Friends</div>
				<div class="mt-2 font-alagard text-2xl text-cyan-300">{data.profileView.stats.friends}</div>
			</div>
		</section>

		{#if data.mutuals}
			<section class="grid gap-4 lg:grid-cols-3">
				<div class="rounded border border-white/10 bg-black/40 p-4">
					<h3 class="font-alagard text-sm text-white/80">Mutual Followers</h3>
					<ul class="mt-2 space-y-1 text-xs text-white/70">
						{#if data.mutuals.mutualFollowers.length === 0}
							<li>None yet</li>
						{:else}
							{#each data.mutuals.mutualFollowers as user (user.id)}
								<li>
									<a href={`/social/${user.id}`} class="hover:underline">{user.displayName}</a>
								</li>
							{/each}
						{/if}
					</ul>
				</div>
				<div class="rounded border border-white/10 bg-black/40 p-4">
					<h3 class="font-alagard text-sm text-white/80">Mutual Following</h3>
					<ul class="mt-2 space-y-1 text-xs text-white/70">
						{#if data.mutuals.mutualFollowing.length === 0}
							<li>None yet</li>
						{:else}
							{#each data.mutuals.mutualFollowing as user (user.id)}
								<li>
									<a href={`/social/${user.id}`} class="hover:underline">{user.displayName}</a>
								</li>
							{/each}
						{/if}
					</ul>
				</div>
				<div class="rounded border border-white/10 bg-black/40 p-4">
					<h3 class="font-alagard text-sm text-white/80">Common Opponents</h3>
					<ul class="mt-2 space-y-1 text-xs text-white/70">
						{#if data.mutuals.commonOpponents.length === 0}
							<li>None yet</li>
						{:else}
							{#each data.mutuals.commonOpponents as user (user.id)}
								<li>
									<a href={`/social/${user.id}`} class="hover:underline">{user.displayName}</a>
								</li>
							{/each}
						{/if}
					</ul>
				</div>
			</section>
		{/if}
	</div>
</main>
