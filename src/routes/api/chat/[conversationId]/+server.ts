// API endpoint for messages in a conversation
// GET retrieves messages, POST sends a new message

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getMessages, sendMessage, markMessagesRead } from '$lib/server/chat.js';
import { broadcastMessage } from '$lib/server/chat/chatHub.js';

export const GET: RequestHandler = async ({ params, url, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') ?? '50', 10)));
	const before = url.searchParams.get('before') ?? undefined;

	try {
		const messages = await getMessages(locals.user.id, params.conversationId, limit, before);
		return json({ messages });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to get messages' },
			{ status: 400 }
		);
	}
};

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = (await request.json()) as { content: string };
	if (!body.content?.trim()) return json({ error: 'Missing content' }, { status: 400 });

	try {
		const message = await sendMessage(locals.user.id, params.conversationId, body.content);
		broadcastMessage(message);
		return json({ message });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to send message' },
			{ status: 400 }
		);
	}
};

export const PATCH: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	try {
		const count = await markMessagesRead(locals.user.id, params.conversationId);
		return json({ success: true, markedRead: count });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to mark as read' },
			{ status: 400 }
		);
	}
};
