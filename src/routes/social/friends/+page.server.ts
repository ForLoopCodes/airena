// Server-side data loading and form actions for social hub
// Handles friend requests, follows, user relationships, and challenges

import { fail, redirect } from '@sveltejs/kit';
import { generateMap } from '$lib/server/engine/mapGenerator';
import { supabaseAdmin } from '$lib/server/supabase.js';
import type { Actions, PageServerLoad } from './$types.js';
import {
	listFriendRequests,
	listSocialBuckets,
	setFollowState,
	updateFriendRequestStatus,
	sendFriendRequest,
	removeFriend,
	listActiveMatchesByUser
} from '$lib/server/social.js';
import { listPendingChallenges } from '$lib/server/challenge/dbChallenges.js';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(303, '/login?redirect=/social/friends');

	const seed = 42;
	const map = generateMap(seed);

	const [buckets, requests, challenges] = await Promise.all([
		listSocialBuckets(locals.user.id),
		listFriendRequests(locals.user.id),
		listPendingChallenges(locals.user.id)
	]);

	const relatedUserIds = [
		...buckets.followers.map((user) => user.id),
		...buckets.following.map((user) => user.id),
		...buckets.friends.map((user) => user.id)
	];
	const activeMatchesByUser = await listActiveMatchesByUser(relatedUserIds);

	return { map, seed, user: locals.user, buckets, requests, activeMatchesByUser, challenges };
};

export const actions: Actions = {
	respondRequest: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Unauthorized' });
		const formData = await request.formData();
		const requestId = String(formData.get('requestId') ?? '').trim();
		const decision = String(formData.get('decision') ?? '').trim() as
			| 'accept'
			| 'decline'
			| 'cancel';

		if (!requestId) return fail(400, { message: 'Missing requestId' });
		if (!['accept', 'decline', 'cancel'].includes(decision))
			return fail(400, { message: 'Invalid decision' });

		try {
			await updateFriendRequestStatus(locals.user.id, requestId, decision);
			return { success: true };
		} catch (err) {
			return fail(400, {
				message: err instanceof Error ? err.message : 'Failed to update request'
			});
		}
	},

	unfollow: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Unauthorized' });
		const formData = await request.formData();
		const targetUserId = String(formData.get('targetUserId') ?? '').trim();
		if (!targetUserId) return fail(400, { message: 'Missing targetUserId' });

		try {
			await setFollowState(locals.user.id, targetUserId, false);
			return { success: true };
		} catch (err) {
			return fail(400, { message: err instanceof Error ? err.message : 'Unfollow failed' });
		}
	},

	sendRequestByUsername: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Unauthorized' });
		const formData = await request.formData();
		const username = String(formData.get('username') ?? '').trim();

		if (!username) return fail(400, { message: 'Please enter a username' });

		try {
			const { data: targetUser, error: findError } = await supabaseAdmin
				.from('users')
				.select('id')
				.eq('display_name', username)
				.maybeSingle();

			if (findError || !targetUser) return fail(404, { message: `User "${username}" not found` });
			if (targetUser.id === locals.user.id)
				return fail(400, { message: 'Cannot send request to yourself' });

			await sendFriendRequest(locals.user.id, targetUser.id);
			return { success: true, requestSent: true };
		} catch (err) {
			return fail(400, { message: err instanceof Error ? err.message : 'Failed to send request' });
		}
	},

	removeFriend: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Unauthorized' });
		const formData = await request.formData();
		const targetUserId = String(formData.get('targetUserId') ?? '').trim();
		if (!targetUserId) return fail(400, { message: 'Missing targetUserId' });

		try {
			await removeFriend(locals.user.id, targetUserId);
			return { success: true, friendRemoved: true };
		} catch (err) {
			return fail(400, { message: err instanceof Error ? err.message : 'Removal failed' });
		}
	}
};
