<script lang="ts">
	import { enhance } from '$app/forms';
	import AnimatedBackground from '$lib/components/AnimatedBackground.svelte';
	import type { PageProps } from './$types.js';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>AIRENA — Admin</title>
</svelte:head>

<AnimatedBackground />
<main class="relative z-10 min-h-screen px-4 py-8 text-white">
	<div class="mx-auto flex w-full max-w-6xl flex-col gap-6">
		<div class="flex items-center justify-between">
			<h1 class="font-alagard text-3xl">ADMIN</h1>
			<a href="/" class="font-alagard text-sm text-indigo-300 hover:underline">Back Home</a>
		</div>

		{#if form?.message}
			<div class="rounded bg-red-900/50 px-4 py-2 text-sm text-red-300">{form.message}</div>
		{/if}

		<section class="rounded border border-white/10 bg-black/40 p-4">
			<h2 class="font-alagard text-xl">Prize Pool</h2>
			<div class="mt-3 rounded bg-white/5 p-3">
				<div class="text-xs text-white/60">Current Balance</div>
				<div class="font-alagard text-lg text-emerald-300">{data.prizePoolSol.toFixed(4)} SOL</div>
				<div class="mt-1 text-xs text-white/40">Paid weekly to top 3: 60% / 30% / 10%</div>
			</div>
		</section>

		<section class="rounded border border-white/10 bg-black/40 p-4">
			<h2 class="font-alagard text-xl">Run Weekly Payout</h2>
			<p class="mt-2 text-sm text-white/70">
				Transfers prize pool SOL to current week's top 3 leaders (60/30/10 split).
			</p>
			<form method="POST" action="?/runWeeklyLeaderPayout" use:enhance class="mt-3">
				<button
					type="submit"
					class="rounded bg-emerald-700 px-4 py-2 font-alagard text-sm hover:bg-emerald-600"
				>
					Run Weekly Leader Payout
				</button>
			</form>

			{#if form?.payoutResult}
				<div class="mt-4 rounded border border-white/10 bg-white/5 p-3 text-xs text-white/80">
					<div>
						{form.payoutResult.monthLabel} — Week {form.payoutResult.weekNumber} ({form.payoutResult
							.weekLabel})
					</div>
					<div class="mt-1">Run key: {form.payoutResult.runKey}</div>
					<div class="mt-1">Pool: {(form.payoutResult.poolLamports / 1_000_000_000).toFixed(4)} SOL</div>
					<div class="mt-3 space-y-1">
						{#each form.payoutResult.results as item (item.userId)}
							<div class="rounded bg-black/30 px-2 py-1">
								<div>
									#{item.rank}
									{item.displayName} — {item.rewardSol.toFixed(4)} SOL — {item.status}
								</div>
								{#if item.txSignature}
									<div class="font-mono text-[10px] text-emerald-300">{item.txSignature}</div>
								{/if}
								{#if item.error}
									<div class="text-rose-300">{item.error}</div>
								{/if}
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</section>

		<section class="rounded border border-white/10 bg-black/40 p-4">
			<h2 class="font-alagard text-xl">Promote Admin</h2>
			<form method="POST" action="?/promoteAdmin" use:enhance class="mt-3 space-y-3">
				<input
					name="userId"
					placeholder="User UUID"
					class="w-full rounded bg-gray-900 px-3 py-2 text-sm"
					required
				/>
				<button
					type="submit"
					class="rounded bg-purple-700 px-4 py-2 font-alagard text-sm hover:bg-purple-600"
					>Promote</button
				>
			</form>
		</section>
	</div>
</main>
