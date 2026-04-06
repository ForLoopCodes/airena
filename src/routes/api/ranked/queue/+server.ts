import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { joinQueue, leaveQueue, isInQueue, type RankedQueueEntry } from '$lib/server/match/rankedQueue.js';
import { loadOrCreateRating } from '$lib/server/rating/ratingUpdater.js';
import { findActiveMatchForPlayer } from '$lib/server/match/matchStore.js';
import { PublicKey } from '@solana/web3.js';

function isValidPublicKey(address: string): boolean {
	try {
		new PublicKey(address);
		return true;
	} catch {
		return false;
	}
}

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const body = await request.json();
	const displayName = (body.displayName as string)?.trim();
	const walletAddress = body.walletAddress as string;

	if (!displayName) {
		return json({ error: 'Missing displayName' }, { status: 400 });
	}
	if (!walletAddress || !isValidPublicKey(walletAddress)) {
		return json({ error: 'Invalid wallet address' }, { status: 400 });
	}

	const userId = locals.user.id;

	if (findActiveMatchForPlayer(userId)) {
		return json({ error: 'Already in an active match' }, { status: 409 });
	}
	if (isInQueue(userId)) {
		return json({ error: 'Already in ranked queue' }, { status: 409 });
	}

	// Load current Glicko rating
	const rating = await loadOrCreateRating(userId);

	const entry: RankedQueueEntry = {
		playerId: userId,
		displayName,
		walletAddress,
		rating: rating.rating,
		rd: rating.rd,
		joinedAt: Date.now()
	};

	const result = joinQueue(entry);
	if (!result.success) {
		return json({ error: result.error }, { status: 409 });
	}

	return json({ queued: true, rating: rating.rating });
};

export const DELETE: RequestHandler = async ({ locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	leaveQueue(locals.user.id);
	return json({ left: true });
};
