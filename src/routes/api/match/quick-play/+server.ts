// Handles quick-play matchmaking by joining oldest open lobby when possible.
// Falls back to creating fresh lobby when join attempts fail.
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { listMatches } from '$lib/server/match/matchStore.js';
import { createNewMatch, joinExistingMatch } from '$lib/server/match/matchManager.js';
import { getMatch } from '$lib/server/match/matchStore.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const { displayName } = (await request.json()) as { displayName?: string };
	const trimmedDisplayName = displayName?.trim();

	if (!trimmedDisplayName) {
		return json({ error: 'Missing displayName' }, { status: 400 });
	}

	const userId = locals.user.id;

	const openLobby = listMatches()
		.filter(
			(match) =>
				match.phase === 'lobby' &&
				match.matchType === 'casual' &&
				match.playerB === null &&
				match.playerA !== null &&
				match.playerA.id !== userId
		)
		.sort((a, b) => a.createdAt - b.createdAt)[0];

	if (openLobby) {
		const result = joinExistingMatch(openLobby.matchId, userId, trimmedDisplayName);
		if (result.success) {
			await supabaseAdmin
				.from('matches')
				.update({ player_b_id: userId, status: 'lobby' })
				.eq('id', openLobby.matchId);
			return json({ matchId: openLobby.matchId, slot: 'B' });
		}
	}

	let matchId: string;
	try {
		matchId = createNewMatch(userId, trimmedDisplayName);
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : 'Failed to create match' }, { status: 409 });
	}

	const createdMatch = getMatch(matchId);
	await supabaseAdmin.from('matches').upsert(
		{
			id: matchId,
			player_a_id: userId,
			status: 'lobby',
			match_seed: createdMatch?.matchSeed ?? Math.floor(Math.random() * 2147483647),
			is_moneymatch: false,
			match_type: 'casual',
			created_at: new Date().toISOString()
		},
		{ onConflict: 'id' }
	);
	return json({ matchId, slot: 'A' });
};
