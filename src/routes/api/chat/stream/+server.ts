// SSE stream for real-time chat message delivery
// Connects user to chat hub with heartbeat keep-alive

import type { RequestHandler } from './$types.js';
import { listConversations } from '$lib/server/chat.js';
import { addChatConnection, removeChatConnection } from '$lib/server/chat/chatHub.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return new Response('Unauthorized', { status: 401 });

	const userId = locals.user.id;
	const conversations = await listConversations(userId);
	const conversationIds = conversations.map((c) => c.id);

	let connRef: ReturnType<typeof addChatConnection> | null = null;
	let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

	const stream = new ReadableStream<string>({
		start(controller) {
			connRef = addChatConnection(userId, controller, conversationIds);
			controller.enqueue(': connected\n\n');

			heartbeatInterval = setInterval(() => {
				try {
					controller.enqueue(': heartbeat\n\n');
				} catch {
					if (heartbeatInterval) clearInterval(heartbeatInterval);
				}
			}, 15000);
		},
		cancel() {
			if (heartbeatInterval) clearInterval(heartbeatInterval);
			if (connRef) removeChatConnection(connRef);
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no'
		}
	});
};
