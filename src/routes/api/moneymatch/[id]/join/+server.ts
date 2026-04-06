import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { joinExistingMatch } from '$lib/server/match/matchManager.js';
import { getMatch } from '$lib/server/match/matchStore.js';
import { getEscrowPublicKey } from '$lib/server/solana/config.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import { PublicKey } from '@solana/web3.js';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const match = getMatch(params.id);
	if (!match) {
		return json({ error: 'Match not found' }, { status: 404 });
	}
	if (!match.isMoneymatch) {
		return json({ error: 'Not a moneymatch' }, { status: 400 });
	}

	const body = await request.json();
	const displayName = body.displayName as string;
	const walletAddress = body.walletAddress as string;

	if (!displayName) {
		return json({ error: 'Missing displayName' }, { status: 400 });
	}

	try {
		new PublicKey(walletAddress);
	} catch {
		return json({ error: 'Invalid wallet address' }, { status: 400 });
	}

	const result = joinExistingMatch(params.id, locals.user.id, displayName);
	if (!result.success) {
		return json({ error: result.error }, { status: 400 });
	}

	// Set player B wallet
	match.deposits.playerB.walletAddress = walletAddress;

	// Update DB
	await supabaseAdmin.from('matches').update({ player_b_id: locals.user.id }).eq('id', params.id);

	// Create pending deposit record for player B
	await supabaseAdmin.from('moneymatch_transactions').insert({
		match_id: params.id,
		player_id: locals.user.id,
		tx_type: 'deposit',
		amount_lamports: Number(match.betAmountLamports),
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
	return json({
		success: true,
		escrowAddress: escrowKey.toBase58(),
		betAmountLamports: Number(match.betAmountLamports)
	});
};
