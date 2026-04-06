// API endpoint to decline a pending challenge
// Notifies challenger via SSE and removes challenge from store

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { declineChallenge } from '$lib/server/challenge/challengeStore.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = await request.json();
	const challengeId = String(body.challengeId ?? '').trim();
	if (!challengeId) return json({ error: 'Missing challengeId' }, { status: 400 });

	try {
		declineChallenge(locals.user.id, challengeId);
		return json({ success: true });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to decline challenge' },
			{ status: 400 }
		);
	}
};
