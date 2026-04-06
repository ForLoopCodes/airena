// API endpoint for listing and creating shared builds
// GET returns builds by filter, POST shares a new build

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { shareBuild, listSharedBuilds, type ShareBuildRequest } from '$lib/server/builds.js';

export const GET: RequestHandler = async ({ url, locals }) => {
	const filter = (url.searchParams.get('filter') ?? 'public') as 'public' | 'friends' | 'mine';
	const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') ?? '50', 10)));
	const offset = Math.max(0, parseInt(url.searchParams.get('offset') ?? '0', 10));

	try {
		const builds = await listSharedBuilds(locals.user?.id ?? null, filter, limit, offset);
		return json({ builds });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to list builds' },
			{ status: 500 }
		);
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json()) as ShareBuildRequest;
	if (!body.loadoutId?.trim()) return json({ error: 'Missing loadoutId' }, { status: 400 });
	if (!body.title?.trim()) return json({ error: 'Missing title' }, { status: 400 });

	try {
		const build = await shareBuild(locals.user.id, body);
		return json({ build });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to share build' },
			{ status: 400 }
		);
	}
};
