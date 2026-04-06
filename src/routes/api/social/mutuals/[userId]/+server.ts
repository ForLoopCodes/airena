import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { listMutualsAndOpponents } from '$lib/server/social.js';

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const userId = String(params.userId ?? '').trim();
	if (!userId) return json({ error: 'Missing userId' }, { status: 400 });

	try {
		const mutuals = await listMutualsAndOpponents(locals.user.id, userId);
		return json(mutuals);
	} catch (error) {
		return json(
			{ error: error instanceof Error ? error.message : 'Unable to load mutuals' },
			{ status: 400 }
		);
	}
};
