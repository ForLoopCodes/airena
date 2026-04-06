import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getSocialProfileView } from '$lib/server/social.js';

export const GET: RequestHandler = async ({ locals, params }) => {
	const userId = String(params.userId ?? '').trim();
	if (!userId) return json({ error: 'Missing userId' }, { status: 400 });

	const profile = await getSocialProfileView(locals.user?.id ?? null, userId);
	if (!profile) return json({ error: 'Profile not found' }, { status: 404 });
	if (profile.isPrivate) return json({ error: 'Profile is private' }, { status: 403 });

	return json(profile);
};
