import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { createNewMatch } from '$lib/server/match/matchManager.js';
import { getMatch } from '$lib/server/match/matchStore.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const body = await request.json();
	const displayName = body.displayName as string;

	if (!displayName) {
		return json({ error: 'Missing displayName' }, { status: 400 });
	}

	let matchId: string;
	try {
		matchId = createNewMatch(locals.user.id, displayName);
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : 'Failed to create match' }, { status: 409 });
	}

	const createdMatch = getMatch(matchId);
	const { error } = await supabaseAdmin.from('matches').upsert(
		{
			id: matchId,
			player_a_id: locals.user.id,
			status: 'lobby',
			match_seed: createdMatch?.matchSeed ?? Math.floor(Math.random() * 2147483647),
			is_moneymatch: false,
			match_type: 'casual',
			created_at: new Date().toISOString()
		},
		{ onConflict: 'id' }
	);

	if (error) {
		return json({ error: error.message }, { status: 500 });
	}

	return json({ matchId });
};
