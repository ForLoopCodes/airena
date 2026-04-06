// API endpoint for single build operations: GET, PUT, DELETE
// Handles fetching, updating, and deleting shared builds by ID

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getSharedBuild, updateBuild, deleteBuild } from '$lib/server/builds.js';

export const GET: RequestHandler = async ({ params, locals }) => {
	try {
		const build = await getSharedBuild(params.id, locals.user?.id ?? null);
		if (!build) return json({ error: 'Build not found' }, { status: 404 });
		return json({ build });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to get build' },
			{ status: 500 }
		);
	}
};

export const PUT: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json()) as {
		title?: string;
		description?: string;
		visibility?: 'public' | 'friends' | 'private';
	};

	try {
		await updateBuild(locals.user.id, params.id, body);
		return json({ success: true });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to update build' },
			{ status: 400 }
		);
	}
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	try {
		await deleteBuild(locals.user.id, params.id);
		return json({ success: true });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to delete build' },
			{ status: 400 }
		);
	}
};
