// API endpoint for challenge actions: accept, decline, cancel
// POST with action field to perform the corresponding operation

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import {
	acceptDbChallenge,
	declineDbChallenge,
	cancelDbChallenge
} from '$lib/server/challenge/dbChallenges.js';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json()) as { action: 'accept' | 'decline' | 'cancel' };
	if (!['accept', 'decline', 'cancel'].includes(body.action)) {
		return json({ error: 'Invalid action' }, { status: 400 });
	}

	try {
		if (body.action === 'accept') {
			const matchId = await acceptDbChallenge(locals.user.id, params.id);
			return json({ success: true, matchId });
		}
		if (body.action === 'decline') {
			await declineDbChallenge(locals.user.id, params.id);
			return json({ success: true });
		}
		await cancelDbChallenge(locals.user.id, params.id);
		return json({ success: true });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to process challenge' },
			{ status: 400 }
		);
	}
};
