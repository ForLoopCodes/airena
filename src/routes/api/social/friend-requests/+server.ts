import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import {
	listFriendRequests,
	listSocialBuckets,
	sendFriendRequest,
	updateFriendRequestStatus
} from '$lib/server/social.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const [requests, buckets] = await Promise.all([
		listFriendRequests(locals.user.id),
		listSocialBuckets(locals.user.id)
	]);

	return json({
		incoming: requests.incoming,
		outgoing: requests.outgoing,
		friends: buckets.friends
	});
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json().catch(() => ({}))) as {
		action?: 'send' | 'accept' | 'decline' | 'cancel';
		targetUserId?: string;
		requestId?: string;
		message?: string;
	};

	const action = String(body.action ?? '');
	if (action === 'send') {
		const targetUserId = String(body.targetUserId ?? '').trim();
		if (!targetUserId) return json({ error: 'targetUserId is required' }, { status: 400 });
		try {
			const friendRequest = await sendFriendRequest(locals.user.id, targetUserId, body.message);
			return json({ success: true, friendRequest });
		} catch (error) {
			return json(
				{ error: error instanceof Error ? error.message : 'Unable to send friend request' },
				{ status: 400 }
			);
		}
	}

	if (action === 'accept' || action === 'decline' || action === 'cancel') {
		const requestId = String(body.requestId ?? '').trim();
		if (!requestId) return json({ error: 'requestId is required' }, { status: 400 });
		try {
			const friendRequest = await updateFriendRequestStatus(locals.user.id, requestId, action);
			return json({ success: true, friendRequest });
		} catch (error) {
			return json(
				{ error: error instanceof Error ? error.message : 'Unable to update friend request' },
				{ status: 400 }
			);
		}
	}

	return json({ error: 'Unknown action' }, { status: 400 });
};
