import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getSocialRelationship, getSocialStats, setFollowState } from '$lib/server/social.js';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json().catch(() => ({}))) as {
		targetUserId?: string;
		action?: 'follow' | 'unfollow';
	};

	const targetUserId = String(body.targetUserId ?? '').trim();
	if (!targetUserId) return json({ error: 'targetUserId is required' }, { status: 400 });

	const shouldFollow = body.action !== 'unfollow';

	try {
		await setFollowState(locals.user.id, targetUserId, shouldFollow);
		const [stats, relationship] = await Promise.all([
			getSocialStats(targetUserId),
			getSocialRelationship(locals.user.id, targetUserId)
		]);
		return json({ success: true, stats, relationship });
	} catch (error) {
		return json(
			{ error: error instanceof Error ? error.message : 'Unable to update follow state' },
			{ status: 400 }
		);
	}
};
