import type { GameState, Team, ClientUnit } from '$lib/types/game.js';
import type {
	SquadSelectionRequest,
	LobbyEvent,
	LobbySyncEvent,
	MatchEndEvent,
	FinalMatchState,
	EventEnvelope
} from '$lib/types/protocol.js';
import { TOWER_MAX_HP } from '$lib/types/game.js';
import {
	createMatch as storeCreateMatch,
	createMoneymatch as storeCreateMoneymatch,
	getMatch,
	joinMatch as storeJoinMatch,
	submitSquad as storeSubmitSquad,
	setReady as storeSetReady,
	canStartMatch,
	initializeGameState,
	findActiveMatchForPlayer,
	removePlayerFromMatch,
	deleteMatch,
	listMatches
} from './matchStore.js';
import { createConnectionManager, type ConnectionManager } from './connectionManager.js';
import { createEventBroadcaster, type EventBroadcaster } from './eventBroadcaster.js';
import { runMatch } from '../engine/gameEngine.js';
// import { createDeterministicAI } from '../engine/deterministicAI.js';
import type { ActionProvider } from '../engine/turnResolver.js';
import { getEscrowPublicKey } from '../solana/config.js';
import { handleMoneyMatchPayout, refundDeposit } from '../solana/escrow.js';
import { updateRatingsForMatch } from '../rating/ratingUpdater.js';
import { supabaseAdmin } from '../supabase.js';

// Global singletons
const connectionManager = createConnectionManager();
const lobbyStreams = new Map<string, Set<ReadableStreamDefaultController<string>>>();

export function getConnectionManager(): ConnectionManager {
	return connectionManager;
}

export function createNewMatch(playerId: string, displayName: string): string {
	const existing = findActiveMatchForPlayer(playerId);
	if (existing) {
		throw new Error(`Already in active match ${existing.matchId}`);
	}
	const matchId = generateMatchId();
	storeCreateMatch(matchId, playerId, displayName);
	return matchId;
}

export function createNewMoneymatch(
	playerId: string,
	displayName: string,
	betAmountLamports: bigint,
	walletAddress: string
): string {
	const existing = findActiveMatchForPlayer(playerId);
	if (existing) {
		throw new Error(`Already in active match ${existing.matchId}`);
	}
	const matchId = generateMatchId();
	storeCreateMoneymatch(matchId, playerId, displayName, betAmountLamports, walletAddress);
	return matchId;
}

export function joinExistingMatch(
	matchId: string,
	playerId: string,
	displayName: string
): { success: boolean; error?: string } {
	const existing = findActiveMatchForPlayer(playerId);
	if (existing) {
		return { success: false, error: `Already in active match ${existing.matchId}` };
	}
	const result = storeJoinMatch(matchId, playerId, displayName);
	if (!result) {
		return { success: false, error: 'Cannot join match' };
	}

	broadcastLobbyEvent(matchId, {
		type: 'lobbyPlayerJoined',
		playerId,
		displayName,
		slot: 'B'
	});

	return { success: true };
}

export function submitPlayerSquad(
	matchId: string,
	playerId: string,
	squad: SquadSelectionRequest
): { success: boolean; error?: string } {
	const success = storeSubmitSquad(matchId, playerId, squad);
	if (!success) {
		return { success: false, error: 'Cannot submit squad' };
	}

	const match = getMatch(matchId);
	if (!match) return { success: false, error: 'Match not found' };

	const slot = match.playerA?.id === playerId ? 'A' : 'B';
	const unitSummaries = squad.units.map((u) => ({
		unitClass: u.unitClass,
		model: u.model,
		name: u.name
	}));

	broadcastLobbyEvent(matchId, {
		type: 'lobbySquadLocked',
		playerId,
		unitSummaries
	});

	return { success: true };
}

export function setPlayerReady(
	matchId: string,
	playerId: string,
	ready: boolean
): { success: boolean; shouldStart: boolean; error?: string } {
	const success = storeSetReady(matchId, playerId, ready);
	if (!success) {
		return { success: false, shouldStart: false, error: 'Cannot set ready state' };
	}

	const match = getMatch(matchId);
	if (!match) return { success: false, shouldStart: false, error: 'Match not found' };

	broadcastLobbyEvent(matchId, {
		type: 'lobbyReadyState',
		playerA: match.playerA?.ready ?? false,
		playerB: match.playerB?.ready ?? false
	});

	const shouldStart = canStartMatch(matchId);
	if (shouldStart) {
		// Start countdown
		startMatchCountdown(matchId);
	}

	return { success: true, shouldStart };
}

async function startMatchCountdown(matchId: string): Promise<void> {

	// 3-second countdown
	for (let i = 3; i >= 1; i--) {
		broadcastLobbyEvent(matchId, {
			type: 'lobbyCountdown',
			secondsRemaining: i
		});
		await sleep(1000);
	}

	broadcastLobbyEvent(matchId, {
		type: 'lobbyMatchStarting',
		matchId
	});

	// Initialize game state and start match
	const gameState = await initializeGameState(matchId);
	if (!gameState) return;

	await supabaseAdmin
		.from('matches')
		.update({ status: 'running', started_at: new Date().toISOString() })
		.eq('id', matchId);

	const match = getMatch(matchId);
	if (!match) return;

	const broadcaster = createEventBroadcaster(matchId, connectionManager);

	// Deterministic AI boss mode — disabled for now
	const actionProvider: ActionProvider | undefined = undefined;

	// Run the match in the background
	runMatch(gameState, match.prompts, broadcaster, actionProvider)
		.then(() => {
			match.phase = 'finished';
			if (match.isMoneymatch && gameState.winner) {
				handleMoneyMatchPayout(matchId, gameState.winner).catch((err) => {
					console.error(`Moneymatch payout failed for ${matchId}:`, err);
				});
			}
		})
		.catch((err) => {
			match.phase = 'finished';
			console.error(`Match ${matchId} failed:`, err);
		});
}

export function getLobbyState(matchId: string): LobbySyncEvent | null {
	const match = getMatch(matchId);
	if (!match) return null;

	return {
		type: 'lobbySync',
		matchId,
		phase: match.phase,
		playerA: match.playerA
			? {
					displayName: match.playerA.displayName,
					squadLocked: match.playerA.squad !== null,
					ready: match.playerA.ready
				}
			: null,
		playerB: match.playerB
			? {
					displayName: match.playerB.displayName,
					squadLocked: match.playerB.squad !== null,
					ready: match.playerB.ready
				}
			: null,
		moneymatch: match.isMoneymatch
			? {
					betAmountLamports: Number(match.betAmountLamports),
					escrowStatus: match.escrowStatus ?? 'awaiting_deposits',
					escrowAddress: getEscrowPublicKey()?.toBase58() ?? '',
					playerADeposited: match.deposits.playerA.verified,
					playerBDeposited: match.deposits.playerB.verified,
					playerATxSignature: match.deposits.playerA.txSignature,
					playerBTxSignature: match.deposits.playerB.txSignature,
					fundingDeadlineIso: match.fundingDeadline
						? new Date(match.fundingDeadline).toISOString()
						: null
				}
			: undefined
	};
}

export function broadcastDepositVerified(matchId: string, slot: 'A' | 'B', escrowStatus: string, txSignature: string): void {
	broadcastLobbyEvent(matchId, {
		type: 'lobbyDepositVerified',
		slot,
		escrowStatus,
		txSignature
	});
}

// ── Lobby Leave & Cleanup ────────────────────────────────────────

const graceTimers = new Map<string, ReturnType<typeof setTimeout>>();

function graceTimerKey(matchId: string, playerId: string): string {
	return `${matchId}:${playerId}`;
}

export function startGraceTimer(matchId: string, playerId: string): void {
	const key = graceTimerKey(matchId, playerId);
	if (graceTimers.has(key)) return;

	const timer = setTimeout(() => {
		graceTimers.delete(key);
		leaveLobby(matchId, playerId);
	}, 30_000);

	graceTimers.set(key, timer);
}

export function cancelGraceTimer(matchId: string, playerId: string): void {
	const key = graceTimerKey(matchId, playerId);
	const timer = graceTimers.get(key);
	if (timer) {
		clearTimeout(timer);
		graceTimers.delete(key);
	}
}

function cancelGraceTimersForMatch(matchId: string): void {
	const prefix = `${matchId}:`;
	for (const [key, timer] of graceTimers) {
		if (key.startsWith(prefix)) {
			clearTimeout(timer);
			graceTimers.delete(key);
		}
	}
}

function closeLobbyStreams(matchId: string): void {
	const streams = lobbyStreams.get(matchId);
	if (!streams) return;
	for (const controller of streams) {
		try {
			controller.close();
		} catch {
			/* already closed */
		}
	}
	lobbyStreams.delete(matchId);
}

export function leaveLobby(
	matchId: string,
	playerId: string
): { success: boolean; error?: string } {
	const match = getMatch(matchId);
	if (!match) return { success: true };

	if (match.phase !== 'lobby') {
		return { success: false, error: 'Cannot leave a match in progress' };
	}

	if (match.isMoneymatch && match.escrowStatus === 'funded') {
		return { success: false, error: 'Cannot leave a funded moneymatch' };
	}

	const isPlayerA = match.playerA?.id === playerId;
	const isPlayerB = match.playerB?.id === playerId;
	if (!isPlayerA && !isPlayerB) {
		return { success: true };
	}

	const result = removePlayerFromMatch(matchId, playerId);

	if (result.matchDeleted) {
		broadcastLobbyEvent(matchId, {
			type: 'lobbyClosed',
			reason: 'hostLeft'
		});
		closeLobbyStreams(matchId);
		cancelGraceTimersForMatch(matchId);

		Promise.resolve(
			supabaseAdmin.from('matches').update({ status: 'cancelled' }).eq('id', matchId)
		).catch((err: unknown) => console.error(`Failed to cancel match ${matchId} in DB:`, err));
	} else if (result.removedSlot === 'B') {
		broadcastLobbyEvent(matchId, {
			type: 'lobbyPlayerLeft',
			playerId,
			slot: 'B'
		});

		Promise.resolve(
			supabaseAdmin.from('matches').update({ player_b_id: null }).eq('id', matchId)
		).catch((err: unknown) =>
			console.error(`Failed to clear player B for ${matchId} in DB:`, err)
		);
	}

	cancelGraceTimer(matchId, playerId);

	return { success: true };
}

// Stale lobby cleanup: remove lobbies older than 15 minutes
const STALE_LOBBY_TIMEOUT_MS = 15 * 60 * 1000;
const STALE_CLEANUP_INTERVAL_MS = 60 * 1000;

setInterval(() => {
	const now = Date.now();
	for (const match of listMatches()) {
		if (match.phase !== 'lobby') continue;
		if (match.isMoneymatch && match.escrowStatus === 'funded') continue;
		if (now - match.createdAt > STALE_LOBBY_TIMEOUT_MS) {
			broadcastLobbyEvent(match.matchId, {
				type: 'lobbyClosed',
				reason: 'staleCleanup'
			});
			closeLobbyStreams(match.matchId);
			cancelGraceTimersForMatch(match.matchId);
			deleteMatch(match.matchId);
		}
	}
}, STALE_CLEANUP_INTERVAL_MS);

// Ranked funding deadline: disband lobby if deposits not completed within deadline
const FUNDING_CHECK_INTERVAL_MS = 5_000;

setInterval(() => {
	const now = Date.now();
	for (const match of listMatches()) {
		if (match.phase !== 'lobby') continue;
		if (!match.fundingDeadline) continue;
		if (match.escrowStatus === 'funded') continue; // already funded, no deadline

		const remaining = Math.max(0, match.fundingDeadline - now);
		const secondsRemaining = Math.ceil(remaining / 1000);

		if (remaining > 0) {
			// Broadcast countdown
			broadcastLobbyEvent(match.matchId, {
				type: 'lobbyFundingCountdown',
				secondsRemaining
			});
			return;
		}

		// Deadline expired — refund any single deposit and close lobby
		console.log(`[Ranked] Funding deadline expired for match ${match.matchId}, disbanding`);

		const refundPromises: Promise<unknown>[] = [];
		if (match.deposits.playerA.verified && match.deposits.playerA.walletAddress && match.playerA) {
			refundPromises.push(
				refundDeposit(
					match.matchId,
					match.playerA.id,
					match.deposits.playerA.walletAddress,
					match.betAmountLamports!
				).catch((err) => console.error(`Refund failed for playerA in ${match.matchId}:`, err))
			);
		}
		if (match.deposits.playerB.verified && match.deposits.playerB.walletAddress && match.playerB) {
			refundPromises.push(
				refundDeposit(
					match.matchId,
					match.playerB.id,
					match.deposits.playerB.walletAddress,
					match.betAmountLamports!
				).catch((err) => console.error(`Refund failed for playerB in ${match.matchId}:`, err))
			);
		}

		Promise.all(refundPromises).then(() => {
			supabaseAdmin
				.from('matches')
				.update({ status: 'cancelled', escrow_status: 'refunded' })
				.eq('id', match.matchId)
				.then(({ error }) => {
					if (error) console.error(`Failed to cancel match ${match.matchId}:`, error);
				});
		});

		broadcastLobbyEvent(match.matchId, {
			type: 'lobbyClosed',
			reason: 'fundingExpired'
		});
		closeLobbyStreams(match.matchId);
		cancelGraceTimersForMatch(match.matchId);
		deleteMatch(match.matchId);
	}
}, FUNDING_CHECK_INTERVAL_MS);

// ── Lobby SSE ────────────────────────────────────────────────────

export function addLobbyStream(
	matchId: string,
	controller: ReadableStreamDefaultController<string>
): void {
	let streams = lobbyStreams.get(matchId);
	if (!streams) {
		streams = new Set();
		lobbyStreams.set(matchId, streams);
	}
	streams.add(controller);
}

export function removeLobbyStream(
	matchId: string,
	controller: ReadableStreamDefaultController<string>
): void {
	const streams = lobbyStreams.get(matchId);
	if (streams) {
		streams.delete(controller);
		if (streams.size === 0) {
			lobbyStreams.delete(matchId);
		}
	}
}

function broadcastLobbyEvent(matchId: string, event: LobbyEvent): void {
	const streams = lobbyStreams.get(matchId);
	if (!streams) return;

	const message = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

	for (const controller of streams) {
		try {
			controller.enqueue(message);
		} catch {
			streams.delete(controller);
		}
	}
}

export async function forfeitMatch(
	matchId: string,
	playerId: string
): Promise<{ success: boolean; winner?: Team; error?: string }> {
	const match = getMatch(matchId);
	if (!match) return { success: false, error: 'Match not found' };
	if (match.phase !== 'running') return { success: false, error: 'Match not in progress' };

	const forfeitingTeam: Team | null =
		match.playerA?.id === playerId ? 'A' : match.playerB?.id === playerId ? 'B' : null;
	if (!forfeitingTeam) return { success: false, error: 'Not a participant' };

	const winner: Team = forfeitingTeam === 'A' ? 'B' : 'A';
	match.phase = 'finished';
	if (match.gameState) match.gameState.winner = winner;
	const gameState = match.gameState;
	const survivingUnitsA = gameState
		? [...gameState.units.values()]
				.filter((unit) => unit.team === 'A' && unit.alive)
				.map(
					(unit): ClientUnit => ({
						id: unit.id,
						name: unit.name,
						unitClass: unit.unitClass,
						team: unit.team,
						hp: unit.hp,
						maxHp: unit.maxHp,
						position: unit.position,
						alive: unit.alive,
						cooldownRemaining: gameState.cooldowns.get(unit.id) ?? 0
					})
				)
		: [];
	const survivingUnitsB = gameState
		? [...gameState.units.values()]
				.filter((unit) => unit.team === 'B' && unit.alive)
				.map(
					(unit): ClientUnit => ({
						id: unit.id,
						name: unit.name,
						unitClass: unit.unitClass,
						team: unit.team,
						hp: unit.hp,
						maxHp: unit.maxHp,
						position: unit.position,
						alive: unit.alive,
						cooldownRemaining: gameState.cooldowns.get(unit.id) ?? 0
					})
				)
		: [];

	const finalState: FinalMatchState = {
		towerAHp: gameState?.towers.A.hp ?? TOWER_MAX_HP,
		towerBHp: gameState?.towers.B.hp ?? TOWER_MAX_HP,
		survivingUnitsA,
		survivingUnitsB,
		totalRounds: gameState?.round ?? 0
	};

	// Compute Glicko-2 rating changes for ranked forfeits
	let ratingChangeA = 0;
	let ratingChangeB = 0;
	if (match.matchType === 'ranked' && match.playerA && match.playerB) {
		try {
			const result = await updateRatingsForMatch(
				matchId,
				match.playerA.id,
				match.playerB.id,
				winner
			);
			ratingChangeA = result.changeA;
			ratingChangeB = result.changeB;
		} catch (err) {
			console.error(`Rating update failed for forfeit ${matchId}:`, err);
		}
	}

	const matchEnd: MatchEndEvent = {
		type: 'matchEnd',
		winner,
		winCondition: 'forfeit',
		finalState,
		efficiencyA: 0,
		efficiencyB: 0,
		ratingChangeA,
		ratingChangeB
	};

	const finishedAt = new Date().toISOString();
	const { error: finishError } = await supabaseAdmin
		.from('matches')
		.update({
			status: 'finished',
			winner,
			win_condition: 'forfeit',
			finished_at: finishedAt
		})
		.eq('id', matchId);

	if (finishError) {
		const { error: fallbackFinishError } = await supabaseAdmin
			.from('matches')
			.update({ status: 'finished', winner, finished_at: finishedAt })
			.eq('id', matchId);

		if (fallbackFinishError) {
			return { success: false, error: fallbackFinishError.message };
		}
	}

	const broadcaster = createEventBroadcaster(matchId, connectionManager);
	const sequenceId = (match.gameState?.eventLog.at(-1)?.sequenceId ?? 0) + 1;
	const envelope: EventEnvelope = {
		matchId,
		timestamp: Date.now(),
		sequenceId,
		payload: matchEnd
	};
	if (gameState) {
		gameState.eventLog.push(envelope);
	}

	await supabaseAdmin.from('match_events').upsert(
		{
			match_id: matchId,
			sequence_id: sequenceId,
			event_type: 'matchEnd',
			payload: matchEnd
		},
		{ onConflict: 'match_id,sequence_id' }
	);

	await supabaseAdmin.from('match_results').upsert(
		{
			match_id: matchId,
			tower_a_hp: finalState.towerAHp,
			tower_b_hp: finalState.towerBHp,
			total_rounds: finalState.totalRounds,
			efficiency_a: 0,
			efficiency_b: 0,
			rating_change_a: ratingChangeA,
			rating_change_b: ratingChangeB
		},
		{ onConflict: 'match_id' }
	);

	broadcaster.broadcast(envelope);

	return { success: true, winner };
}

// ── Helpers ──────────────────────────────────────────────────────

function generateMatchId(): string {
	const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
	let id = '';
	for (let i = 0; i < 8; i++) {
		id += chars[Math.floor(Math.random() * chars.length)];
	}
	return id;
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

