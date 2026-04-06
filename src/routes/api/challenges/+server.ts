// API endpoint for listing and creating DB-backed challenges
// GET returns pending challenges, POST creates a new challenge

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { createDbChallenge, listPendingChallenges } from '$lib/server/challenge/dbChallenges.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	try {
		const challenges = await listPendingChallenges(locals.user.id);
		return json(challenges);
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to list challenges' },
			{ status: 500 }
		);
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json()) as {
		challengedId: string;
		betAmount?: number;
		message?: string;
	};
	if (!body.challengedId?.trim()) return json({ error: 'Missing challengedId' }, { status: 400 });

	try {
		const challenge = await createDbChallenge(
			locals.user.id,
			body.challengedId,
			body.betAmount ?? 0,
			body.message
		);
		return json({ challenge });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to create challenge' },
			{ status: 400 }
		);
	}
};
