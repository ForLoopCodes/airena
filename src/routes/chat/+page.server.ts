// Server load function for chat page
// Fetches conversations list for authenticated user

import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types.js';
import { listConversations, getUnreadCount } from '$lib/server/chat.js';
import { listSocialBuckets } from '$lib/server/social.js';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) throw redirect(303, '/login');

	const [conversations, unreadCount, buckets] = await Promise.all([
		listConversations(locals.user.id),
		getUnreadCount(locals.user.id),
		listSocialBuckets(locals.user.id)
	]);

	return { conversations, unreadCount, friends: buckets.friends, user: locals.user };
};
