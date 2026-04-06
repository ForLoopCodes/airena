import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { createNewMoneymatch } from '$lib/server/match/matchManager.js';
import { listMatches } from '$lib/server/match/matchStore.js';
import { getEscrowPublicKey, solToLamports, lamportsToSol } from '$lib/server/solana/config.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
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
	const displayName = body.displayName as string;
	const betAmountSol = body.betAmountSol as number;
	const walletAddress = body.walletAddress as string;

	if (!displayName) {
		return json({ error: 'Missing displayName' }, { status: 400 });
	}
	if (!betAmountSol || betAmountSol <= 0) {
		return json({ error: 'Invalid bet amount' }, { status: 400 });
	}
	if (betAmountSol < 0.01 || betAmountSol > 100) {
		return json({ error: 'Bet must be between 0.01 and 100 SOL' }, { status: 400 });
	}
	if (!walletAddress || !isValidPublicKey(walletAddress)) {
		return json({ error: 'Invalid wallet address' }, { status: 400 });
	}

	const betAmountLamports = solToLamports(betAmountSol);
	let matchId: string;
	try {
		matchId = createNewMoneymatch(
			locals.user.id,
			displayName,
			betAmountLamports,
			walletAddress
		);
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : 'Failed to create match' }, { status: 409 });
	}

	// Persist match to DB
	await supabaseAdmin.from('matches').insert({
		id: matchId,
		player_a_id: locals.user.id,
		status: 'lobby',
		is_moneymatch: true,
		match_type: 'moneymatch',
		bet_amount_lamports: Number(betAmountLamports),
		escrow_status: 'awaiting_deposits',
		match_seed: Math.floor(Math.random() * 2147483647)
	});

	// Create pending deposit record for player A
	await supabaseAdmin.from('moneymatch_transactions').insert({
		match_id: matchId,
		player_id: locals.user.id,
		tx_type: 'deposit',
		amount_lamports: Number(betAmountLamports),
		wallet_address: walletAddress,
		status: 'pending'
	});

	// Upsert player wallet
	await supabaseAdmin.from('player_wallets').upsert({
		player_id: locals.user.id,
		wallet_address: walletAddress,
		linked_at: new Date().toISOString()
	});

	const escrowKey = getEscrowPublicKey();
	if (!escrowKey) return json({ error: 'Escrow not configured' }, { status: 503 });
	return json({ matchId, escrowAddress: escrowKey.toBase58() });
};

export const GET: RequestHandler = async () => {
	const allMatches = listMatches();
	const moneymatches = allMatches
		.filter((m) => m.isMoneymatch && m.phase === 'lobby')
		.map((m) => ({
			matchId: m.matchId,
			betAmountSol: m.betAmountLamports ? lamportsToSol(m.betAmountLamports) : 0,
			betAmountLamports: m.betAmountLamports ? Number(m.betAmountLamports) : 0,
			creatorDisplayName: m.playerA?.displayName ?? 'Unknown',
			createdAt: new Date(m.createdAt).toISOString(),
			hasOpponent: m.playerB !== null,
			escrowStatus: m.escrowStatus
		}));

	return json({ matches: moneymatches });
};
