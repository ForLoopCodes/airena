// In-memory ranked matchmaking queue with Glicko-based skill matching.
// Pairs players by rating proximity, expanding search range over time.

import { createRankedMatch, RANKED_BET_LAMPORTS, findActiveMatchForPlayer } from './matchStore.js';
import { supabaseAdmin } from '../supabase.js';

export type RankedQueueEntry = {
	playerId: string;
	displayName: string;
	walletAddress: string;
	rating: number;
	rd: number;
	joinedAt: number;
};

export type QueueEvent =
	| { type: 'queue_joined'; position: number; rating: number }
	| { type: 'queue_position'; position: number; estimatedWaitSec: number }
	| { type: 'match_found'; matchId: string };

const queue: RankedQueueEntry[] = [];
const listeners = new Map<string, (event: QueueEvent) => void>();

const BASE_SEARCH_RANGE = 100;
const RANGE_EXPAND_PER_5S = 50;
const FALLBACK_AFTER_MS = 60_000; // match anyone after 60s
const STALE_ENTRY_MS = 5 * 60 * 1000; // remove after 5 min
const MATCH_INTERVAL_MS = 3_000;

// ── Queue management ─────────────────────────────────────────────

export function joinQueue(entry: RankedQueueEntry): { success: boolean; error?: string } {
	// Prevent duplicates
	if (queue.some((e) => e.playerId === entry.playerId)) {
		return { success: false, error: 'Already in ranked queue' };
	}
	if (findActiveMatchForPlayer(entry.playerId)) {
		return { success: false, error: 'Already in an active match' };
	}

	queue.push(entry);

	// Notify the joining player
	const listener = listeners.get(entry.playerId);
	if (listener) {
		listener({ type: 'queue_joined', position: queue.length, rating: entry.rating });
	}

	// Try to match immediately
	tryMatch();

	return { success: true };
}

export function leaveQueue(playerId: string): boolean {
	const index = queue.findIndex((e) => e.playerId === playerId);
	if (index === -1) return false;
	queue.splice(index, 1);
	listeners.delete(playerId);
	return true;
}

export function isInQueue(playerId: string): boolean {
	return queue.some((e) => e.playerId === playerId);
}

export function getQueueSize(): number {
	return queue.length;
}

export function addQueueListener(playerId: string, callback: (event: QueueEvent) => void): void {
	listeners.set(playerId, callback);
}

export function removeQueueListener(playerId: string): void {
	listeners.delete(playerId);
}

// ── Matching logic ───────────────────────────────────────────────

function searchRange(entry: RankedQueueEntry): number {
	const elapsed = Date.now() - entry.joinedAt;
	const expansions = Math.floor(elapsed / 5000);
	return BASE_SEARCH_RANGE + expansions * RANGE_EXPAND_PER_5S;
}

function tryMatch(): void {
	if (queue.length < 2) return;

	const now = Date.now();

	// Clean stale entries first
	for (let i = queue.length - 1; i >= 0; i--) {
		if (now - queue[i].joinedAt > STALE_ENTRY_MS) {
			const removed = queue.splice(i, 1)[0];
			listeners.delete(removed.playerId);
		}
	}

	// Sort by join time (oldest first)
	const sorted = [...queue].sort((a, b) => a.joinedAt - b.joinedAt);

	for (let i = 0; i < sorted.length; i++) {
		const playerA = sorted[i];
		if (!queue.includes(playerA)) continue; // already matched

		const rangeA = searchRange(playerA);
		const pastFallback = now - playerA.joinedAt >= FALLBACK_AFTER_MS;

		let bestMatch: RankedQueueEntry | null = null;
		let bestDiff = Infinity;

		for (let j = i + 1; j < sorted.length; j++) {
			const candidate = sorted[j];
			if (!queue.includes(candidate)) continue; // already matched

			const diff = Math.abs(playerA.rating - candidate.rating);
			const rangeB = searchRange(candidate);

			// Both players must be within each other's search window, or fallback applies
			const inRange = diff <= rangeA && diff <= rangeB;
			const candidatePastFallback = now - candidate.joinedAt >= FALLBACK_AFTER_MS;

			if (inRange || pastFallback || candidatePastFallback) {
				if (diff < bestDiff) {
					bestDiff = diff;
					bestMatch = candidate;
				}
			}
		}

		if (bestMatch) {
			createRankedMatchFromQueue(playerA, bestMatch);
		}
	}
}

function generateMatchId(): string {
	const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
	let id = '';
	for (let i = 0; i < 8; i++) {
		id += chars[Math.floor(Math.random() * chars.length)];
	}
	return id;
}

async function createRankedMatchFromQueue(
	entryA: RankedQueueEntry,
	entryB: RankedQueueEntry
): Promise<void> {
	// Remove both from queue
	const idxA = queue.findIndex((e) => e.playerId === entryA.playerId);
	if (idxA !== -1) queue.splice(idxA, 1);
	const idxB = queue.findIndex((e) => e.playerId === entryB.playerId);
	if (idxB !== -1) queue.splice(idxB, 1);

	const matchId = generateMatchId();

	// Create in-memory match
	createRankedMatch(
		matchId,
		entryA.playerId,
		entryA.displayName,
		entryA.walletAddress,
		entryB.playerId,
		entryB.displayName,
		entryB.walletAddress
	);

	// Persist to DB
	await supabaseAdmin.from('matches').insert({
		id: matchId,
		player_a_id: entryA.playerId,
		player_b_id: entryB.playerId,
		status: 'lobby',
		is_moneymatch: true,
		match_type: 'ranked',
		bet_amount_lamports: Number(RANKED_BET_LAMPORTS),
		escrow_status: 'awaiting_deposits',
		match_seed: Math.floor(Math.random() * 2147483647),
		created_at: new Date().toISOString()
	});

	// Create pending deposit records
	await Promise.all([
		supabaseAdmin.from('moneymatch_transactions').insert({
			match_id: matchId,
			player_id: entryA.playerId,
			tx_type: 'deposit',
			amount_lamports: Number(RANKED_BET_LAMPORTS),
			wallet_address: entryA.walletAddress,
			status: 'pending'
		}),
		supabaseAdmin.from('moneymatch_transactions').insert({
			match_id: matchId,
			player_id: entryB.playerId,
			tx_type: 'deposit',
			amount_lamports: Number(RANKED_BET_LAMPORTS),
			wallet_address: entryB.walletAddress,
			status: 'pending'
		}),
		// Upsert player wallets
		supabaseAdmin.from('player_wallets').upsert(
			{ player_id: entryA.playerId, wallet_address: entryA.walletAddress, linked_at: new Date().toISOString() },
			{ onConflict: 'player_id' }
		),
		supabaseAdmin.from('player_wallets').upsert(
			{ player_id: entryB.playerId, wallet_address: entryB.walletAddress, linked_at: new Date().toISOString() },
			{ onConflict: 'player_id' }
		)
	]);

	// Notify both players
	const listenerA = listeners.get(entryA.playerId);
	const listenerB = listeners.get(entryB.playerId);
	if (listenerA) listenerA({ type: 'match_found', matchId });
	if (listenerB) listenerB({ type: 'match_found', matchId });

	listeners.delete(entryA.playerId);
	listeners.delete(entryB.playerId);
}

// ── Periodic matching + position updates ─────────────────────────

setInterval(() => {
	tryMatch();

	// Send position updates to all queued players
	for (let i = 0; i < queue.length; i++) {
		const entry = queue[i];
		const listener = listeners.get(entry.playerId);
		if (listener) {
			const elapsed = (Date.now() - entry.joinedAt) / 1000;
			listener({
				type: 'queue_position',
				position: i + 1,
				estimatedWaitSec: Math.max(0, 30 - elapsed)
			});
		}
	}
}, MATCH_INTERVAL_MS);
