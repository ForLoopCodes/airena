import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { leaveLobby } from '$lib/server/match/matchManager.js';

export const POST: RequestHandler = async ({ params, locals, request }) => {
	let playerId: string | null = locals.user?.id ?? null;

	if (!playerId) {
		try {
			const body = await request.json();
			playerId = body.playerId ?? null;
		} catch {
			// empty body or not JSON
		}
	}

	if (!playerId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const result = leaveLobby(params.id, playerId);
	if (!result.success) {
		return json({ error: result.error }, { status: 400 });
	}

	return json({ success: true });
};
