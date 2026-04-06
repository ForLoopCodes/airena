import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { joinExistingMatch } from '$lib/server/match/matchManager.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const matchId = params.id;
	const body = await request.json();
	const displayName = body.displayName as string;

	if (!displayName) {
		return json({ error: 'Missing displayName' }, { status: 400 });
	}

	const result = joinExistingMatch(matchId, locals.user.id, displayName);
	if (!result.success) {
		return json({ error: result.error }, { status: 400 });
	}

	await supabaseAdmin
		.from('matches')
		.update({ player_b_id: locals.user.id, status: 'lobby' })
		.eq('id', matchId);

	return json({ success: true });
};
