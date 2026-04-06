import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getMatch } from '$lib/server/match/matchStore.js';
import { handleMoneyMatchPayout } from '$lib/server/solana/escrow.js';

export const POST: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const match = getMatch(params.id);
	if (!match) {
		return json({ error: 'Match not found (may have been cleared from memory)' }, { status: 404 });
	}

	if (!match.isMoneymatch || !match.betAmountLamports) {
		return json({ error: 'Not a moneymatch' }, { status: 400 });
	}

	if (match.escrowStatus === 'paid_out' || match.escrowStatus === 'refunded') {
		return json({ error: `Payout already completed (status: ${match.escrowStatus})` }, { status: 400 });
	}

	// Only participants can retry
	const isPlayerA = match.playerA?.id === locals.user.id;
	const isPlayerB = match.playerB?.id === locals.user.id;
	if (!isPlayerA && !isPlayerB) {
		return json({ error: 'Not a participant in this match' }, { status: 403 });
	}

	if (!match.gameState?.winner) {
		return json({ error: 'Match has not finished yet' }, { status: 400 });
	}

	await handleMoneyMatchPayout(params.id, match.gameState.winner);

	// Re-read to check if it succeeded
	const updated = getMatch(params.id);
	const newStatus = updated?.escrowStatus ?? 'unknown';

	return json({ success: true, escrowStatus: newStatus });
};
