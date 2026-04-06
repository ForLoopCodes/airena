import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getMatch } from '$lib/server/match/matchStore.js';
import { verifyDeposit } from '$lib/server/solana/escrow.js';
import { broadcastDepositVerified } from '$lib/server/match/matchManager.js';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const match = getMatch(params.id);
	if (!match) {
		return json({ error: 'Match not found' }, { status: 404 });
	}
	if (!match.isMoneymatch || !match.betAmountLamports) {
		return json({ error: 'Not a moneymatch' }, { status: 400 });
	}
	if (match.escrowStatus !== 'awaiting_deposits') {
		return json({ error: 'Deposits already completed' }, { status: 400 });
	}

	const body = await request.json();
	const txSignature = body.txSignature as string;
	const walletAddress = body.walletAddress as string;

	if (!txSignature || !walletAddress) {
		return json({ error: 'Missing txSignature or walletAddress' }, { status: 400 });
	}

	// Determine which player this is
	const isPlayerA = match.playerA?.id === locals.user.id;
	const isPlayerB = match.playerB?.id === locals.user.id;

	if (!isPlayerA && !isPlayerB) {
		return json({ error: 'Not a participant in this match' }, { status: 403 });
	}

	const deposit = isPlayerA ? match.deposits.playerA : match.deposits.playerB;
	if (deposit.verified) {
		return json({ error: 'Deposit already verified' }, { status: 400 });
	}

	const result = await verifyDeposit(
		walletAddress,
		txSignature,
		match.betAmountLamports,
		params.id,
		locals.user.id
	);

	if (!result.verified) {
		return json({ error: result.error ?? 'Deposit verification failed' }, { status: 400 });
	}

	// Mark deposit as verified
	deposit.verified = true;
	deposit.txSignature = txSignature;
	deposit.walletAddress = walletAddress;

	// Check if both deposits are verified
	if (match.deposits.playerA.verified && match.deposits.playerB.verified) {
		match.escrowStatus = 'funded';
	}

	// Broadcast deposit verified event
	broadcastDepositVerified(params.id, isPlayerA ? 'A' : 'B', match.escrowStatus ?? 'awaiting_deposits', txSignature);

	return json({
		verified: true,
		escrowStatus: match.escrowStatus
	});
};
