<script lang="ts">
	// Chat message bubble component for conversation display
	// Shows sender name, message content, timestamp, and read status

	import type { ChatMessage } from '$lib/server/chat.js';

	let {
		message,
		isSelf = false
	}: {
		message: ChatMessage;
		isSelf?: boolean;
	} = $props();

	const timeStr = $derived(
		new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
	);
</script>

<div class="flex {isSelf ? 'justify-end' : 'justify-start'}">
	<div
		class="max-w-[75%] rounded-lg px-3 py-2 {isSelf
			? 'bg-blue-600 text-white'
			: 'bg-neutral-200 text-neutral-900'}"
	>
		{#if !isSelf}
			<p class="text-[10px] font-medium text-neutral-500">{message.senderName}</p>
		{/if}
		<p class="text-sm break-words">{message.content}</p>
		<div class="mt-0.5 flex items-center justify-end gap-1">
			<span class="text-[9px] {isSelf ? 'text-blue-200' : 'text-neutral-400'}">{timeStr}</span>
			{#if isSelf && message.readAt}
				<span class="text-[9px] text-blue-200">Read</span>
			{/if}
		</div>
	</div>
</div>
