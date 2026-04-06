// API endpoint to cancel an outgoing challenge
// Only challenger can cancel, notifies challenged user via SSE

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { cancelChallenge } from '$lib/server/challenge/challengeStore.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = await request.json();
	const challengeId = String(body.challengeId ?? '').trim();
	if (!challengeId) return json({ error: 'Missing challengeId' }, { status: 400 });

	try {
		cancelChallenge(locals.user.id, challengeId);
		return json({ success: true });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to cancel challenge' },
			{ status: 400 }
		);
	}
};
