<script lang="ts">
	// Chat page with conversation list and real-time messaging
	// Supports selecting conversations and sending messages with SSE updates

	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import type { PageProps } from './$types.js';
	import type { ChatMessage } from '$lib/server/chat.js';

	let { data }: PageProps = $props();

	let selectedConvId = $state<string | null>(null);
	let messages = $state<ChatMessage[]>([]);
	let messageInput = $state('');
	let messagesContainer: HTMLDivElement | undefined = $state(undefined);

	const selectedConv = $derived(data.conversations.find((c) => c.id === selectedConvId));

	async function selectConversation(convId: string) {
		selectedConvId = convId;
		const res = await fetch(`/api/chat/${convId}`);
		const json = (await res.json()) as { messages: ChatMessage[] };
		messages = json.messages ?? [];
		scrollToBottom();
		await fetch(`/api/chat/${convId}`, { method: 'PATCH' });
		await invalidateAll();
	}

	async function startConversation(partnerId: string) {
		const res = await fetch('/api/chat/conversations', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ partnerId })
		});
		const json = (await res.json()) as { conversationId: string };
		if (json.conversationId) {
			await invalidateAll();
			await selectConversation(json.conversationId);
		}
	}

	async function sendMessage() {
		if (!selectedConvId || !messageInput.trim()) return;
		const content = messageInput.trim();
		messageInput = '';

		const res = await fetch(`/api/chat/${selectedConvId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ content })
		});
		const json = (await res.json()) as { message: ChatMessage };
		if (json.message) {
			messages = [...messages, json.message];
			scrollToBottom();
		}
	}

	function scrollToBottom() {
		setTimeout(() => {
			if (messagesContainer) messagesContainer.scrollTop = messagesContainer.scrollHeight;
		}, 50);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			sendMessage();
		}
	}

	onMount(() => {
		const eventSource = new EventSource('/api/chat/stream');
		eventSource.addEventListener('message', (e) => {
			const event = JSON.parse(e.data) as { type: string; message: ChatMessage };
			if (event.type === 'message' && event.message.conversationId === selectedConvId) {
				messages = [...messages, event.message];
				scrollToBottom();
			}
			invalidateAll();
		});
		return () => eventSource.close();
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
	const conversationBannerHeight = $derived(isPhone ? 980 : isTablet ? 820 : 760);
	const chatBannerHeight = $derived(isPhone ? 1020 : isTablet ? 860 : 760);
	const sendButtonScale = $derived(isPhone ? 1.7 : 2);
</script>

<svelte:head>
	<title>AIRENA - Chat</title>
</svelte:head>

<div class="fixed inset-0 bg-slate-900"></div>
<div class="fixed inset-0 z-0 bg-black/60 backdrop-blur-sm"></div>

<main class="relative z-10 min-h-screen px-4 py-8 text-white">
	<div class="mx-auto mt-20 flex w-full max-w-5xl flex-col gap-8">
		<div class="flex flex-wrap items-center justify-between gap-4">
			<h1 class={`font-alagard drop-shadow ${headingSize}`}>MESSAGES</h1>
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

		<div class={`grid gap-6 ${isTablet ? '' : 'lg:grid-cols-[300px_1fr]'}`}>
			<UIBanner class="w-full" height={conversationBannerHeight} scale={2} minHeight={750}>
				<div class="flex h-full flex-col pt-12 pb-8 text-black">
					<h2 class="pb-2 font-alagard text-lg">CONVERSATIONS</h2>
					<div class="flex-1 overflow-y-auto">
						{#if data.conversations.length === 0}
							<p class="text-center text-xs text-black/40">No conversations yet</p>
						{:else}
							{#each data.conversations as conv (conv.id)}
								<button
									class="w-full rounded-lg p-2 text-left transition-colors hover:bg-black/5 {selectedConvId ===
									conv.id
										? 'bg-black/10'
										: ''}"
									onclick={() => selectConversation(conv.id)}
								>
									<p class="font-alagard text-sm">{conv.partnerName}</p>
									{#if conv.lastMessage}
										<p class="truncate text-xs text-black/60">{conv.lastMessage}</p>
									{/if}
									{#if conv.unreadCount > 0}
										<span class="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] text-white">
											{conv.unreadCount}
										</span>
									{/if}
								</button>
							{/each}
						{/if}
					</div>

					<h2 class="mt-4 pb-2 font-alagard text-lg">START CHAT</h2>
					<div class="max-h-32 overflow-y-auto">
						{#each data.friends as friend (friend.id)}
							{@const hasConv = data.conversations.some((c) => c.partnerId === friend.id)}
							{#if !hasConv}
								<button
									class="w-full rounded-lg p-2 text-left transition-colors hover:bg-black/5"
									onclick={() => startConversation(friend.id)}
								>
									<p class="font-alagard text-xs">{friend.displayName}</p>
								</button>
							{/if}
						{/each}
					</div>
				</div>
			</UIBanner>

			<UIBanner class="w-full" height={chatBannerHeight} scale={2} minHeight={750} flipped={true}>
				<div class="flex h-full flex-col pt-12 pb-8 text-black">
					{#if selectedConv}
						<h2 class="pb-2 font-alagard text-lg">{selectedConv.partnerName}</h2>
						<div bind:this={messagesContainer} class="flex-1 space-y-2 overflow-y-auto px-2">
							{#each messages as msg (msg.id)}
								<ChatBubble message={msg} isSelf={msg.senderId === data.user.id} />
							{/each}
						</div>
						<div class="mt-2 flex gap-2">
							<input
								type="text"
								bind:value={messageInput}
								onkeydown={handleKeydown}
								placeholder="Type a message..."
								class="flex-1 rounded-lg border border-black/20 bg-white/50 px-3 py-2 text-sm"
							/>
							<UIButton variant="tiny" color="blue" scale={sendButtonScale} onclick={sendMessage}>
								<span class="font-alagard text-[10px] text-white">SEND</span>
							</UIButton>
						</div>
					{:else}
						<div class="flex h-full items-center justify-center">
							<p class="text-sm text-black/40">Select a conversation to start chatting</p>
						</div>
					{/if}
				</div>
			</UIBanner>
		</div>
	</div>
</main>
