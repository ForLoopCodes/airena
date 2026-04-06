// SSE stream for real-time challenge notifications
// Connects user to challenge event stream with heartbeat keep-alive

import type { RequestHandler } from './$types.js';
import {
	addUserConnection,
	removeUserConnection,
	getPendingChallenges
} from '$lib/server/challenge/challengeStore.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return new Response('Unauthorized', { status: 401 });

	const userId = locals.user.id;
	let connRef: ReturnType<typeof addUserConnection> | null = null;
	let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

	const stream = new ReadableStream<string>({
		start(controller) {
			connRef = addUserConnection(userId, controller);
			controller.enqueue(': connected\n\n');

			const pending = getPendingChallenges(userId);
			for (const ch of pending) {
				if (ch.challengedId === userId) {
					controller.enqueue(
						`event: challenge_received\ndata: ${JSON.stringify({ type: 'challenge_received', challenge: ch })}\n\n`
					);
				}
			}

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
			if (connRef) removeUserConnection(userId, connRef);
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
