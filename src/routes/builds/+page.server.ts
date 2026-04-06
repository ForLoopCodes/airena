// Server load function for builds gallery page
// Fetches shared builds based on filter with user context

import type { PageServerLoad } from './$types.js';
import { listSharedBuilds } from '$lib/server/builds.js';

export const load: PageServerLoad = async ({ url, locals }) => {
	const filter = (url.searchParams.get('filter') ?? 'public') as 'public' | 'friends' | 'mine';
	const builds = await listSharedBuilds(locals.user?.id ?? null, filter, 50, 0);

	return { builds, filter, user: locals.user };
};
