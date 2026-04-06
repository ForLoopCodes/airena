<!-- Root layout component handling audio, global UI, and challenge notifications -->
<!-- Manages background music, SSE challenge stream, and popup notifications -->

<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import './layout.css';
	import favicon from '$lib/assets/Unit Icons/Warrior.png';

	type Challenge = {
		id: string;
		challengerId: string;
		challengerName: string;
		challengedId: string;
		challengedName: string;
		status: 'pending' | 'accepted' | 'declined' | 'expired';
		createdAt: number;
		expiresAt: number;
		matchId: string | null;
	};

	type ChallengePopup = {
		challengeId: string;
		matchId: string;
		message: string;
		kind: 'accepted' | 'incoming';
		challengerName?: string;
	};

	let { data, children } = $props();
	let audioEl: HTMLAudioElement | undefined = $state(undefined);
	let musicEnabled = $state(true);
	let musicUnavailable = $state(false);
	let inGame = $state(false);
	let popupQueue = $state<ChallengePopup[]>([]);
	let activeChallengePopup = $state<ChallengePopup | null>(null);
	let processing = $state(false);
	let popupError = $state<string | null>(null);

	function showNextPopup() {
		if (inGame || activeChallengePopup || popupQueue.length === 0) return;
		const [next, ...rest] = popupQueue;
		popupQueue = rest;
		activeChallengePopup = next;
		popupError = null;
	}

	function enqueuePopup(popup: ChallengePopup) {
		if (
			activeChallengePopup?.challengeId === popup.challengeId ||
			popupQueue.some((q) => q.challengeId === popup.challengeId)
		)
			return;
		popupQueue = [...popupQueue, popup];
		showNextPopup();
	}

	function dismissPopup() {
		activeChallengePopup = null;
		popupError = null;
		showNextPopup();
	}

	async function acceptChallenge() {
		if (!activeChallengePopup || activeChallengePopup.kind !== 'incoming') return;
		processing = true;
		popupError = null;

		try {
			const res = await fetch('/api/challenge/accept', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ challengeId: activeChallengePopup.challengeId })
			});

			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to accept');
			}

			const { matchId } = await res.json();
			activeChallengePopup = null;
			await goto(`/match/${matchId}`);
			showNextPopup();
		} catch (err) {
			popupError = err instanceof Error ? err.message : 'Failed to accept';
		} finally {
			processing = false;
		}
	}

	async function declineChallenge() {
		if (!activeChallengePopup || activeChallengePopup.kind !== 'incoming') return;
		processing = true;
		popupError = null;

		try {
			const res = await fetch('/api/challenge/decline', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ challengeId: activeChallengePopup.challengeId })
			});

			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to decline');
			}

			dismissPopup();
		} catch (err) {
			popupError = err instanceof Error ? err.message : 'Failed to decline';
		} finally {
			processing = false;
		}
	}

	async function openLobby() {
		if (!activeChallengePopup) return;
		const matchId = activeChallengePopup.matchId;
		activeChallengePopup = null;
		await goto(`/match/${matchId}`);
		showNextPopup();
	}

	function applyMusicState() {
		if (!audioEl || musicUnavailable) return;
		audioEl.volume = 0.25;
		if (musicEnabled) void audioEl.play().catch(() => {});
		else audioEl.pause();
	}

	function toggleMusic() {
		musicEnabled = !musicEnabled;
		applyMusicState();
	}

	onMount(() => {
		const gameStateListener = (event: Event) => {
			const detail = (event as CustomEvent<{ inGame?: boolean }>).detail;
			inGame = detail?.inGame === true;
			if (!inGame) showNextPopup();
		};
		window.addEventListener('airena:game-state', gameStateListener as EventListener);

		const unlockAudio = () => {
			applyMusicState();
			window.removeEventListener('click', unlockAudio);
			window.removeEventListener('keydown', unlockAudio);
		};
		window.addEventListener('click', unlockAudio, { once: true });
		window.addEventListener('keydown', unlockAudio, { once: true });
		applyMusicState();

		const userId = data.user?.id;
		if (!userId)
			return () => {
				window.removeEventListener('click', unlockAudio);
				window.removeEventListener('keydown', unlockAudio);
				window.removeEventListener('airena:game-state', gameStateListener as EventListener);
			};

		let eventSource: EventSource | null = null;
		let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;

		function connectStream() {
			eventSource = new EventSource('/api/challenge/stream');

			eventSource.addEventListener('challenge_received', (e: MessageEvent) => {
				const payload = JSON.parse(e.data) as { challenge: Challenge };
				enqueuePopup({
					challengeId: payload.challenge.id,
					matchId: '',
					message: `${payload.challenge.challengerName} challenged you!`,
					kind: 'incoming',
					challengerName: payload.challenge.challengerName
				});
			});

			eventSource.addEventListener('challenge_accepted', (e: MessageEvent) => {
				const payload = JSON.parse(e.data) as { challengeId: string; matchId: string };
				if (activeChallengePopup?.challengeId === payload.challengeId) {
					activeChallengePopup = { ...activeChallengePopup, matchId: payload.matchId };
				} else {
					enqueuePopup({
						challengeId: payload.challengeId,
						matchId: payload.matchId,
						message: 'Challenge accepted! Open lobby?',
						kind: 'accepted'
					});
				}
			});

			eventSource.addEventListener('challenge_declined', () => {
				dismissPopup();
			});

			eventSource.addEventListener('challenge_expired', (e: MessageEvent) => {
				const payload = JSON.parse(e.data) as { challengeId: string };
				if (activeChallengePopup?.challengeId === payload.challengeId) dismissPopup();
				popupQueue = popupQueue.filter((p) => p.challengeId !== payload.challengeId);
			});

			eventSource.addEventListener('challenge_cancelled', (e: MessageEvent) => {
				const payload = JSON.parse(e.data) as { challengeId: string };
				if (activeChallengePopup?.challengeId === payload.challengeId) dismissPopup();
				popupQueue = popupQueue.filter((p) => p.challengeId !== payload.challengeId);
			});

			eventSource.onerror = () => {
				eventSource?.close();
				reconnectTimeout = setTimeout(connectStream, 3000);
			};
		}

		connectStream();

		return () => {
			eventSource?.close();
			if (reconnectTimeout) clearTimeout(reconnectTimeout);
			window.removeEventListener('click', unlockAudio);
			window.removeEventListener('keydown', unlockAudio);
			window.removeEventListener('airena:game-state', gameStateListener as EventListener);
		};
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>AIRENA: AI Agent Battle Game!</title>
</svelte:head>

<audio
	bind:this={audioEl}
	src="/api/assets/music"
	loop
	preload="metadata"
	onerror={() => {
		musicUnavailable = true;
		musicEnabled = false;
	}}
></audio>

<button
	onclick={toggleMusic}
	disabled={musicUnavailable}
	class="fixed right-4 bottom-4 z-50 rounded border border-white/20 bg-black/70 px-3 py-1.5 font-alagard text-xs text-white/80 hover:bg-black/85"
>
	{musicUnavailable ? 'MUSIC UNAVAILABLE' : musicEnabled ? 'MUSIC ON' : 'MUSIC OFF'}
</button>

{#if activeChallengePopup}
	<div class="fixed inset-0 z-70 flex items-center justify-center bg-black/60 px-4">
		<div
			class="w-full max-w-md rounded-xl border border-white/20 bg-slate-900/95 p-6 text-white shadow-2xl"
		>
			<h2 class="font-alagard text-2xl">
				{activeChallengePopup.kind === 'incoming' ? 'CHALLENGE RECEIVED' : 'CHALLENGE READY'}
			</h2>
			<p class="mt-2 text-sm text-white/80">{activeChallengePopup.message}</p>
			{#if popupError}
				<p class="mt-2 text-sm text-red-400">{popupError}</p>
			{/if}
			<div class="mt-5 flex justify-end gap-3">
				{#if activeChallengePopup.kind === 'incoming'}
					<button
						onclick={declineChallenge}
						disabled={processing}
						class="rounded border border-red-400/40 bg-red-600 px-4 py-2 font-alagard text-xs text-white hover:bg-red-500 disabled:opacity-50"
					>
						{processing ? '...' : 'DECLINE'}
					</button>
					<button
						onclick={acceptChallenge}
						disabled={processing}
						class="rounded border border-green-400/40 bg-green-600 px-4 py-2 font-alagard text-xs text-white hover:bg-green-500 disabled:opacity-50"
					>
						{processing ? '...' : 'ACCEPT'}
					</button>
				{:else}
					<button
						onclick={dismissPopup}
						class="rounded border border-white/25 bg-black/40 px-4 py-2 font-alagard text-xs text-white hover:bg-black/60"
					>
						LATER
					</button>
					<button
						onclick={openLobby}
						class="rounded border border-blue-300/40 bg-blue-600 px-4 py-2 font-alagard text-xs text-white hover:bg-blue-500"
					>
						OPEN LOBBY
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}

{@render children()}
