<script lang="ts">
	// Challenge notification card for incoming/outgoing challenges
	// Shows challenger info, timer, and accept/decline/cancel actions

	import UIButton from '$lib/components/ui/UIButton.svelte';
	import type { DbChallenge } from '$lib/server/challenge/dbChallenges.js';

	let {
		challenge,
		direction,
		onaccept,
		ondecline,
		oncancel
	}: {
		challenge: DbChallenge;
		direction: 'incoming' | 'outgoing';
		onaccept?: (id: string) => void;
		ondecline?: (id: string) => void;
		oncancel?: (id: string) => void;
	} = $props();

	const expiresIn = $derived(() => {
		const ms = new Date(challenge.expiresAt).getTime() - Date.now();
		return Math.max(0, Math.floor(ms / 1000));
	});

	const displayName = $derived(
		direction === 'incoming' ? challenge.challengerName : challenge.challengedName
	);
</script>

<div class="rounded-xl bg-black/10 p-3">
	<div class="flex items-center justify-between">
		<div>
			<p class="font-alagard text-sm text-neutral-900">
				{direction === 'incoming' ? 'Challenge from' : 'Challenge to'}
				{displayName}
			</p>
			{#if challenge.message}
				<p class="text-xs text-neutral-600 italic">"{challenge.message}"</p>
			{/if}
			{#if challenge.betAmount > 0}
				<p class="text-xs text-amber-700">Bet: {challenge.betAmount} credits</p>
			{/if}
			<p class="text-[10px] text-neutral-500">Expires in {expiresIn()}s</p>
		</div>

		<div class="flex gap-2">
			{#if direction === 'incoming'}
				<UIButton variant="tiny" color="blue" scale={2} onclick={() => onaccept?.(challenge.id)}>
					<span class="font-alagard text-[10px] text-white">ACCEPT</span>
				</UIButton>
				<UIButton variant="tiny" color="red" scale={2} onclick={() => ondecline?.(challenge.id)}>
					<span class="font-alagard text-[10px] text-white">DECLINE</span>
				</UIButton>
			{:else}
				<UIButton variant="tiny" color="red" scale={2} onclick={() => oncancel?.(challenge.id)}>
					<span class="font-alagard text-[10px] text-white">CANCEL</span>
				</UIButton>
			{/if}
		</div>
	</div>
</div>
