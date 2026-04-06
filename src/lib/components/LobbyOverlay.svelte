<script lang="ts">
	import type { AppState } from '$lib/game/appState.svelte.js';
	import type { SquadSelectionRequest, LobbyMoneyMatchInfo } from '$lib/types/protocol.js';
	import type { Loadout } from '$lib/types/loadout.js';
	import type { WalletState } from '$lib/game/walletState.svelte.js';
	import { createLobbyConnection, type LobbyConnection } from '$lib/game/matchConnection.js';
	import SquadBuilder, { type SquadUnit } from './SquadBuilder.svelte';
	import LoadoutSelector from './LoadoutSelector.svelte';
	import DepositBanner from './DepositBanner.svelte';
	import { getDefaultPrompt, getDefaultName } from '$lib/utils/defaultPrompts.js';
	import { FREE_MODEL, REASONING_CAPABLE_MODELS, REASONING_EFFORT_OPTIONS } from '$lib/utils/models.js';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Spinner from './ui/Spinner.svelte';

	let {
		appState,
		equippedLoadout = null,
		wallet
	}: {
		appState: AppState;
		equippedLoadout?: Loadout | null;
		wallet: WalletState;
	} = $props();

	// Lobby state from SSE events (slot is fixed for lobby lifetime)
	function getInitialSlot() {
		return appState.playerSlot;
	}
	const initialSlot = getInitialSlot();
	let playerAName = $state(initialSlot === 'A' ? 'You' : 'Host');
	let playerBName = $state<string | null>(initialSlot === 'B' ? 'You' : null);
	let playerAReady = $state(false);
	let playerBReady = $state(false);
	let squadALocked = $state(false);
	let squadBLocked = $state(false);
	let countdown = $state<number | null>(null);

	// Moneymatch state
	let moneymatchInfo = $state<LobbyMoneyMatchInfo | null>(null);
	let fundingSecondsLeft = $state<number | null>(null);

	// Squad config
	let customModel = $state('');
	let squadUnits = $state<SquadUnit[]>([
		{
			unitClass: 'warrior',
			name: getDefaultName('warrior', 0),
			prompt: getDefaultPrompt('warrior'),
			maxTokens: 1024
		},
		{
			unitClass: 'lancer',
			name: getDefaultName('lancer', 1),
			prompt: getDefaultPrompt('lancer'),
			maxTokens: 1024
		},
		{
			unitClass: 'archer',
			name: getDefaultName('archer', 2),
			prompt: getDefaultPrompt('archer'),
			maxTokens: 1024
		},
		{
			unitClass: 'monk',
			name: getDefaultName('monk', 3),
			prompt: getDefaultPrompt('monk'),
			maxTokens: 1024
		},
		{
			unitClass: 'scout',
			name: getDefaultName('scout', 4),
			prompt: getDefaultPrompt('scout'),
			maxTokens: 1024
		}
	]);
	let squadLocked = $state(false);
	let isReady = $state(false);

	// Save loadout state
	let showSaveLoadout = $state(false);
	let saveLoadoutName = $state('');
	let saveLoadoutLoading = $state(false);
	let saveLoadoutError = $state<string | null>(null);

	// Copy invite link state
	let copied = $state(false);

	function copyInviteLink() {
		const url = `${window.location.origin}/match/${appState.matchId}`;
		navigator.clipboard.writeText(url).then(() => {
			copied = true;
			setTimeout(() => {
				copied = false;
			}, 2000);
		});
	}

	// Loading & error state
	let lockSquadLoading = $state(false);
	let lockSquadError = $state<string | null>(null);
	let readyLoading = $state(false);
	let readyError = $state<string | null>(null);
	let apiKey = $state('');

	let reasoningEffort = $state('off');

	const activeModel = $derived(customModel.trim() || FREE_MODEL);
	const needsApiKey = $derived(customModel.trim().length > 0);
	const showReasoningSelector = $derived(
		needsApiKey && REASONING_CAPABLE_MODELS.has(activeModel)
	);
	const canLockSquad = $derived(!needsApiKey || apiKey.trim().length > 0);

	let lobbyConnection: LobbyConnection | null = null;

	function handleLobbyEvent(event: Record<string, unknown>) {
		switch (event.type) {
			case 'lobbyPlayerJoined':
				if (event.slot === 'B') {
					playerBName = event.displayName as string;
				} else {
					playerAName = event.displayName as string;
				}
				break;
			case 'lobbySquadLocked':
				if (event.playerId === appState.playerId) {
					// Our squad was acknowledged
				} else {
					// Other player locked their squad
					if (appState.playerSlot === 'A') {
						squadBLocked = true;
					} else {
						squadALocked = true;
					}
				}
				break;
			case 'lobbyReadyState':
				playerAReady = event.playerA as boolean;
				playerBReady = event.playerB as boolean;
				break;
			case 'lobbyCountdown':
				countdown = event.secondsRemaining as number;
				break;
			case 'lobbyMatchStarting':
				lobbyConnection?.disconnect();
				lobbyConnection = null;
				appState.goToPlaying();
				break;
			case 'lobbyDepositVerified': {
				if (moneymatchInfo) {
					const updated = { ...moneymatchInfo, escrowStatus: event.escrowStatus as string };
					if (event.slot === 'A') {
						updated.playerADeposited = true;
						if (event.txSignature) updated.playerATxSignature = event.txSignature as string;
					} else {
						updated.playerBDeposited = true;
						if (event.txSignature) updated.playerBTxSignature = event.txSignature as string;
					}
					moneymatchInfo = updated;
					// Clear funding countdown once fully funded
					if (updated.escrowStatus === 'funded') {
						fundingSecondsLeft = null;
					}
				}
				break;
			}
			case 'lobbyFundingCountdown':
				fundingSecondsLeft = event.secondsRemaining as number;
				break;
			case 'lobbyPlayerLeft':
			if (event.slot === 'B') {
				playerBName = null;
				squadBLocked = false;
				playerBReady = false;
			}
			break;
		case 'lobbyClosed':
			lobbyConnection?.disconnect();
			lobbyConnection = null;
			appState.goToMenu();
			goto('/');
			break;
		case 'lobbySync': {
				const sync = event as Record<string, unknown>;
				const pA = sync.playerA as {
					displayName: string;
					squadLocked: boolean;
					ready: boolean;
				} | null;
				const pB = sync.playerB as {
					displayName: string;
					squadLocked: boolean;
					ready: boolean;
				} | null;

				playerAName = pA?.displayName ?? (initialSlot === 'A' ? 'You' : 'Host');
				playerBName = pB?.displayName ?? null;
				squadALocked = pA?.squadLocked ?? false;
				squadBLocked = pB?.squadLocked ?? false;
				playerAReady = pA?.ready ?? false;
				playerBReady = pB?.ready ?? false;

				// Sync moneymatch info
				if (sync.moneymatch) {
					moneymatchInfo = sync.moneymatch as LobbyMoneyMatchInfo;
					// Initialize funding countdown from deadline
					const mmInfo = sync.moneymatch as LobbyMoneyMatchInfo;
					if (mmInfo.fundingDeadlineIso && mmInfo.escrowStatus !== 'funded') {
						const remaining = new Date(mmInfo.fundingDeadlineIso).getTime() - Date.now();
						fundingSecondsLeft = Math.max(0, Math.ceil(remaining / 1000));
					} else {
						fundingSecondsLeft = null;
					}
				}

				// Reconcile local state from own slot's server state
				const ownSlotData = appState.playerSlot === 'A' ? pA : pB;
				if (ownSlotData) {
					squadLocked = ownSlotData.squadLocked;
					isReady = ownSlotData.ready;
				}

				// Handle missed lobbyMatchStarting — match already running
				if (sync.phase === 'running') {
					lobbyConnection?.disconnect();
					lobbyConnection = null;
					appState.goToPlaying();
				}
				break;
			}
		}
	}

	// Connect to lobby SSE
	$effect(() => {
		if (appState.matchId) {
			lobbyConnection = createLobbyConnection({
				matchId: appState.matchId,
				playerId: appState.playerId ?? undefined,
				onEvent: handleLobbyEvent
			});
		}

		return () => {
			lobbyConnection?.disconnect();
			lobbyConnection = null;
		};
	});

	// Load "Last Used" from API when no equipped loadout
	onMount(() => {
		if (!equippedLoadout) {
			fetch('/api/loadouts')
				.then((r) => r.json())
				.then((data: { loadouts?: Loadout[] }) => {
					const lastUsed = data.loadouts?.find((l) => l.isLastUsed);
					if (lastUsed) applyLoadout(lastUsed);
				})
				.catch(() => {});
		}
	});

	// Apply equipped loadout reactively (no fetch, just applies config)
	$effect(() => {
		if (equippedLoadout) {
			applyLoadout(equippedLoadout);
		}
	});

	// Auto-dismiss errors
	$effect(() => {
		if (lockSquadError) {
			const t = setTimeout(() => {
				lockSquadError = null;
			}, 3000);
			return () => clearTimeout(t);
		}
	});

	$effect(() => {
		if (readyError) {
			const t = setTimeout(() => {
				readyError = null;
			}, 3000);
			return () => clearTimeout(t);
		}
	});

	$effect(() => {
		if (saveLoadoutError) {
			const t = setTimeout(() => {
				saveLoadoutError = null;
			}, 3000);
			return () => clearTimeout(t);
		}
	});

	function applyLoadout(loadout: Loadout) {
		squadUnits = loadout.units.map((u) => ({
			unitClass: u.unitClass,
			name: u.name,
			prompt: u.prompt,
			maxTokens: u.maxTokens
		}));
		customModel = loadout.model === FREE_MODEL ? '' : loadout.model;
		reasoningEffort = loadout.reasoningEffort ?? 'off';
	}

	function buildUnitsPayload() {
		return squadUnits.map((u, i) => ({
			slotIndex: i,
			unitClass: u.unitClass,
			name: u.name,
			prompt: u.prompt,
			model: activeModel,
			temperature: 0.3,
			maxTokens: u.maxTokens
		}));
	}

	async function lockSquad() {
		if (!appState.matchId) return;
		lockSquadLoading = true;
		lockSquadError = null;

		try {
			const effort = reasoningEffort !== 'off' ? reasoningEffort : undefined;
			const squad: SquadSelectionRequest = {
				reasoningEffort: effort as SquadSelectionRequest['reasoningEffort'],
				units: buildUnitsPayload(),
				openrouterApiKey: apiKey.trim() || undefined
			};

			const res = await fetch(`/api/match/${appState.matchId}/squad`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ squad })
			});

			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to lock squad');
			}

			squadLocked = true;
			if (appState.playerSlot === 'A') {
				squadALocked = true;
			} else {
				squadBLocked = true;
			}

			// Auto-save "Last Used" loadout (fire-and-forget)
			fetch('/api/loadouts/last-used', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: activeModel,
					reasoningEffort: effort,
					units: squadUnits.map((u, i) => ({
						slotIndex: i,
						unitClass: u.unitClass,
						name: u.name,
						prompt: u.prompt,
						maxTokens: u.maxTokens
					}))
				})
			}).catch(() => {});
		} catch (err) {
			lockSquadError = err instanceof Error ? err.message : 'Failed to lock squad';
		} finally {
			lockSquadLoading = false;
		}
	}

	async function saveAsLoadout() {
		if (!saveLoadoutName.trim()) return;
		saveLoadoutLoading = true;
		saveLoadoutError = null;

		try {
			const res = await fetch('/api/loadouts', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name: saveLoadoutName.trim(),
					model: activeModel,
					reasoningEffort: reasoningEffort !== 'off' ? reasoningEffort : undefined,
					units: squadUnits.map((u, i) => ({
						slotIndex: i,
						unitClass: u.unitClass,
						name: u.name,
						prompt: u.prompt,
						maxTokens: u.maxTokens
					}))
				})
			});

			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to save loadout');
			}

			showSaveLoadout = false;
			saveLoadoutName = '';
		} catch (err) {
			saveLoadoutError = err instanceof Error ? err.message : 'Failed to save loadout';
		} finally {
			saveLoadoutLoading = false;
		}
	}

	async function toggleReady() {
		if (!appState.matchId) return;
		readyLoading = true;
		readyError = null;
		const newReady = !isReady;

		try {
			const res = await fetch(`/api/match/${appState.matchId}/ready`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ready: newReady })
			});

			if (!res.ok) {
				const body: { error?: string } | null = await res.json().catch(() => null);
				throw new Error(body?.error ?? 'Failed to update ready state');
			}

			isReady = newReady;
		} catch (err) {
			readyError = err instanceof Error ? err.message : 'Failed to update ready state';
		} finally {
			readyLoading = false;
		}
	}
</script>

<div class="absolute inset-0 flex items-center justify-center overflow-y-auto py-4">
	<div class="w-full max-w-xl rounded-xl border border-white/10 bg-black/80 p-6 backdrop-blur-sm">
		<h2 class="mb-4 text-center font-alagard text-2xl text-white">LOBBY</h2>
		<div class="mb-4 flex items-center justify-center gap-2">
			<p class="font-mono text-xs text-white/40">#{appState.matchId}</p>
			<button
				onclick={copyInviteLink}
				class="rounded border border-white/20 bg-white/5 px-2 py-0.5 font-alagard text-[10px] text-white/50 transition-colors hover:bg-white/10 hover:text-white/80"
			>
				{copied ? 'COPIED!' : 'COPY INVITE LINK'}
			</button>
		</div>

		<!-- Funding countdown for ranked matches -->
		{#if fundingSecondsLeft !== null && moneymatchInfo && moneymatchInfo.escrowStatus !== 'funded'}
			<div class="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-center">
				<p class="font-alagard text-xs text-red-300">DEPOSIT REQUIRED</p>
				<p class="mt-1 font-alagard text-2xl text-red-400">
					{Math.floor(fundingSecondsLeft / 60)}:{String(fundingSecondsLeft % 60).padStart(2, '0')}
				</p>
				<p class="mt-1 font-alagard text-[10px] text-red-300/60">
					Lobby closes if both players don't deposit in time
				</p>
			</div>
		{/if}

		<!-- Moneymatch deposit banner -->
		{#if moneymatchInfo && appState.playerSlot && appState.matchId}
			<div class="mb-4">
				<DepositBanner
					{wallet}
					moneymatch={moneymatchInfo}
					playerSlot={appState.playerSlot}
					matchId={appState.matchId}
					onDepositVerified={(txSig, escrowStatus) => {
						if (!moneymatchInfo) return;
						const updated = { ...moneymatchInfo, escrowStatus };
						if (appState.playerSlot === 'A') {
							updated.playerADeposited = true;
							updated.playerATxSignature = txSig;
						} else {
							updated.playerBDeposited = true;
							updated.playerBTxSignature = txSig;
						}
						moneymatchInfo = updated;
					}}
				/>
			</div>
		{/if}

		<!-- Player slots -->
		<div class="mb-6 flex gap-4">
			<div class="flex-1 rounded-lg border border-blue-500/30 bg-blue-500/10 p-3">
				<div class="mb-1 font-alagard text-xs text-blue-300">PLAYER A</div>
				<div class="font-alagard text-sm text-white">{playerAName}</div>
				<div class="mt-1 text-xs {playerAReady ? 'text-green-400' : 'text-white/30'}">
					{squadALocked ? (playerAReady ? 'READY' : 'Squad Locked') : 'Configuring...'}
				</div>
			</div>
			<div class="flex-1 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
				<div class="mb-1 font-alagard text-xs text-red-300">PLAYER B</div>
				<div class="font-alagard text-sm text-white">
					{playerBName ?? 'Waiting...'}
				</div>
				{#if playerBName}
					<div class="mt-1 text-xs {playerBReady ? 'text-green-400' : 'text-white/30'}">
						{squadBLocked ? (playerBReady ? 'READY' : 'Squad Locked') : 'Configuring...'}
					</div>
				{/if}
			</div>
		</div>

		<!-- Squad config -->
		{#if !squadLocked}
			<div class="mb-4 flex flex-col gap-3">
				<!-- Model -->
				<div>
					<div class="mb-1 font-alagard text-xs text-white/60">MODEL (all units)</div>
					<div class="rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white/70">
						{activeModel}
					</div>
					<input
						type="text"
						bind:value={customModel}
						placeholder="paste custom OpenRouter model ID to override..."
						class="mt-1 w-full rounded border border-white/20 bg-black/60 px-3 py-1.5 font-mono text-xs text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
					/>
				</div>

				<!-- API Key (appears when custom model is entered) -->
				{#if needsApiKey}
					<div>
						<label for="apiKey" class="mb-1 block font-alagard text-xs text-white/60"
							>OPENROUTER API KEY</label
						>
						<input
							id="apiKey"
							type="password"
							bind:value={apiKey}
							placeholder="sk-or-..."
							class="w-full rounded border border-white/20 bg-black/60 px-3 py-1.5 font-mono text-xs text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
						/>
						<p class="mt-0.5 font-mono text-[10px] text-white/30">
							Required for non-default models. Clear the model above to use free Gemini Flash Lite.
						</p>
					</div>
				{/if}

				<!-- Reasoning effort selector -->
				{#if showReasoningSelector}
					<div>
						<label for="reasoning" class="mb-1 block font-alagard text-xs text-white/60"
							>REASONING EFFORT</label
						>
						<select
							id="reasoning"
							bind:value={reasoningEffort}
							class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white focus:border-blue-400 focus:outline-none"
						>
							{#each REASONING_EFFORT_OPTIONS as opt (opt.value)}
								<option value={opt.value}>{opt.label}</option>
							{/each}
						</select>
						<p class="mt-0.5 font-mono text-[10px] text-white/30">
							Enables native reasoning for supported models
						</p>
					</div>
				{/if}

				<!-- Loadout controls -->
				<div class="flex items-center justify-between">
					<div class="font-alagard text-xs text-white/60">SQUAD</div>
					<div class="flex gap-2">
						<LoadoutSelector onSelect={applyLoadout} />
						<button
							onclick={() => {
								showSaveLoadout = !showSaveLoadout;
							}}
							class="rounded border border-white/20 bg-black/40 px-3 py-1 font-alagard text-xs text-white/60 hover:text-white"
						>
							SAVE PRESET
						</button>
					</div>
				</div>

				<!-- Save loadout inline form -->
				{#if showSaveLoadout}
					<div class="flex items-center gap-2 rounded border border-white/10 bg-white/5 p-2">
						<input
							type="text"
							bind:value={saveLoadoutName}
							placeholder="Loadout name..."
							maxlength={50}
							class="flex-1 rounded border border-white/20 bg-black/60 px-2 py-1 font-mono text-xs text-white placeholder-white/20 focus:border-blue-400 focus:outline-none"
						/>
						<button
							disabled={!saveLoadoutName.trim() || saveLoadoutLoading}
							onclick={saveAsLoadout}
							class="rounded bg-blue-600 px-3 py-1 font-alagard text-xs text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
						>
							{#if saveLoadoutLoading}<Spinner size="w-3 h-3" />{:else}SAVE{/if}
						</button>
						<button
							onclick={() => {
								showSaveLoadout = false;
							}}
							class="font-mono text-xs text-white/40 hover:text-white/60"
						>
							X
						</button>
					</div>
					{#if saveLoadoutError}
						<p class="font-alagard text-xs text-red-400">{saveLoadoutError}</p>
					{/if}
				{/if}

				<SquadBuilder bind:squadUnits />

				<div class="text-center">
					<button
						disabled={!canLockSquad || lockSquadLoading}
						onclick={lockSquad}
						class="rounded-lg border border-red-400/30 bg-red-600 px-8 py-3 font-alagard text-sm text-white shadow-lg transition-colors hover:bg-red-500 active:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span class="inline-flex items-center gap-2">
							{#if lockSquadLoading}<Spinner />{/if}
							LOCK SQUAD
						</span>
					</button>
					{#if lockSquadError}
						<p class="mt-2 font-alagard text-xs text-red-400">{lockSquadError}</p>
					{/if}
				</div>
			</div>
		{:else}
			<div class="mb-4 rounded-lg border border-green-500/30 bg-green-500/10 p-3 text-center">
				<div class="font-alagard text-sm text-green-300">SQUAD LOCKED</div>
				<div class="mt-1 text-xs text-white/40">
					{activeModel} &bull; {squadUnits.map((u) => u.unitClass).join(', ')}
				</div>
			</div>

			<!-- Ready button -->
			{#if countdown !== null}
				<div class="text-center">
					<div class="font-alagard text-4xl text-yellow-400">{countdown}</div>
					<div class="font-alagard text-sm text-white/60">Starting...</div>
				</div>
			{:else}
				<div class="text-center">
					<button
						onclick={toggleReady}
						disabled={readyLoading ||
							(moneymatchInfo !== null && moneymatchInfo.escrowStatus !== 'funded')}
						class="rounded-lg border px-8 py-3 font-alagard text-sm text-white shadow-lg transition-colors {isReady
							? 'border-red-400/30 bg-red-600 hover:bg-red-500 active:bg-red-700'
							: 'border-blue-400/30 bg-blue-600 hover:bg-blue-500 active:bg-blue-700'} disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span class="inline-flex items-center gap-2">
							{#if readyLoading}<Spinner />{/if}
							{isReady ? 'READY!' : 'READY UP'}
						</span>
					</button>
					{#if readyError}
						<p class="mt-2 font-alagard text-xs text-red-400">{readyError}</p>
					{/if}
				</div>
			{/if}
		{/if}
	</div>
</div>
