import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { setPlayerReady } from '$lib/server/match/matchManager.js';
import { getMatch } from '$lib/server/match/matchStore.js';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const matchId = params.id;
	const body = await request.json();
	const ready = body.ready as boolean;

	if (typeof ready !== 'boolean') {
		return json({ error: 'Missing ready state' }, { status: 400 });
	}

	if (ready) {
		const match = getMatch(matchId);
		if (!match) return json({ error: 'Match not found' }, { status: 404 });

		const isPlayerA = match.playerA?.id === locals.user.id;
		const player = isPlayerA
			? match.playerA
			: match.playerB?.id === locals.user.id
				? match.playerB
				: null;
		if (!player || !player.squad) {
			return json({ error: 'Squad must be locked first' }, { status: 400 });
		}
	}

	const result = setPlayerReady(matchId, locals.user.id, ready);
	if (!result.success) {
		return json({ error: result.error }, { status: 400 });
	}

	return json({ success: true, shouldStart: result.shouldStart });
};
