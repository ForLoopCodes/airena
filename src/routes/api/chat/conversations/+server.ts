// API endpoint for listing chat conversations
// GET returns all conversations for the authenticated user

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { listConversations, getOrCreateConversation } from '$lib/server/chat.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	try {
		const conversations = await listConversations(locals.user.id);
		return json({ conversations });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to list conversations' },
			{ status: 500 }
		);
	}
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json()) as { partnerId: string };
	if (!body.partnerId?.trim()) return json({ error: 'Missing partnerId' }, { status: 400 });

	try {
		const conversationId = await getOrCreateConversation(locals.user.id, body.partnerId);
		return json({ conversationId });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to create conversation' },
			{ status: 400 }
		);
	}
};
