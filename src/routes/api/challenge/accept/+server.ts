// API endpoint to accept a pending challenge
// Creates match lobby and notifies both parties via SSE

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { acceptChallenge } from '$lib/server/challenge/challengeStore.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = await request.json();
	const challengeId = String(body.challengeId ?? '').trim();
	if (!challengeId) return json({ error: 'Missing challengeId' }, { status: 400 });

	try {
		const matchId = await acceptChallenge(locals.user.id, challengeId);
		return json({ success: true, matchId });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to accept challenge' },
			{ status: 400 }
		);
	}
};
