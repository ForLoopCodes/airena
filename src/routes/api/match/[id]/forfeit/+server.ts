import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { forfeitMatch } from '$lib/server/match/matchManager.js';

export const POST: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const result = await forfeitMatch(params.id, locals.user.id);
	if (!result.success) return json({ error: result.error }, { status: 400 });

	return json({ success: true, winner: result.winner });
};
