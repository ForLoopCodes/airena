// API endpoint for voting on shared builds
// POST with voteType: 1 (upvote), -1 (downvote), 0 (remove)

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { voteBuild } from '$lib/server/builds.js';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json()) as { voteType: number };
	const voteType = body.voteType;

	if (voteType !== 1 && voteType !== -1 && voteType !== 0) {
		return json({ error: 'Invalid vote type' }, { status: 400 });
	}

	try {
		const newCount = await voteBuild(locals.user.id, params.id, voteType as 1 | -1 | 0);
		return json({ success: true, voteCount: newCount });
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : 'Failed to vote' }, { status: 400 });
	}
};
