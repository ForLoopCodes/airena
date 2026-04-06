import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types.js';
import {
	getSocialProfileView,
	listMutualsAndOpponents,
	sendFriendRequest,
	setFollowState
} from '$lib/server/social.js';

export const load: PageServerLoad = async ({ locals, params }) => {
	const userId = String(params.userId ?? '').trim();
	if (!userId) error(400, 'Missing userId');

	const profileView = await getSocialProfileView(locals.user?.id ?? null, userId);
	if (!profileView) error(404, 'Profile not found');
	if (profileView.isPrivate) error(403, 'Profile is private');

	const mutuals =
		locals.user && locals.user.id !== userId
			? await listMutualsAndOpponents(locals.user.id, userId)
			: null;

	return {
		profileView,
		mutuals
	};
};

export const actions: Actions = {
	follow: async ({ locals, params }) => {
		if (!locals.user) return fail(401, { message: 'Login required' });
		const userId = String(params.userId ?? '').trim();
		if (!userId) return fail(400, { message: 'Missing userId' });

		try {
			await setFollowState(locals.user.id, userId, true);
			return { success: true };
		} catch (err) {
			return fail(400, { message: err instanceof Error ? err.message : 'Follow failed' });
		}
	},
	unfollow: async ({ locals, params }) => {
		if (!locals.user) return fail(401, { message: 'Login required' });
		const userId = String(params.userId ?? '').trim();
		if (!userId) return fail(400, { message: 'Missing userId' });

		try {
			await setFollowState(locals.user.id, userId, false);
			return { success: true };
		} catch (err) {
			return fail(400, { message: err instanceof Error ? err.message : 'Unfollow failed' });
		}
	},
	sendFriendRequest: async ({ request, locals, params }) => {
		if (!locals.user) return fail(401, { message: 'Login required' });
		const userId = String(params.userId ?? '').trim();
		if (!userId) return fail(400, { message: 'Missing userId' });

		const formData = await request.formData();
		const message = String(formData.get('message') ?? '').trim();

		try {
			await sendFriendRequest(locals.user.id, userId, message);
			return { success: true };
		} catch (err) {
			return fail(400, {
				message: err instanceof Error ? err.message : 'Friend request failed'
			});
		}
	}
};
