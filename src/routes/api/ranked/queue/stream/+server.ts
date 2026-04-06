import type { RequestHandler } from './$types.js';
import {
	addQueueListener,
	removeQueueListener,
	leaveQueue,
	type QueueEvent
} from '$lib/server/match/rankedQueue.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) {
		return new Response('Unauthorized', { status: 401 });
	}

	const userId = locals.user.id;
	let controllerRef: ReadableStreamDefaultController<string> | null = null;
	let graceTimer: ReturnType<typeof setTimeout> | null = null;

	const stream = new ReadableStream<string>({
		start(controller) {
			controllerRef = controller;

			addQueueListener(userId, (event: QueueEvent) => {
				try {
					controller.enqueue(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
				} catch {
					// stream closed
				}
			});

			// Heartbeat
			const heartbeat = setInterval(() => {
				try {
					controller.enqueue(': heartbeat\n\n');
				} catch {
					clearInterval(heartbeat);
				}
			}, 15_000);
		},
		cancel() {
			// Grace period: remove from queue after 15s if not reconnected
			graceTimer = setTimeout(() => {
				leaveQueue(userId);
				removeQueueListener(userId);
			}, 15_000);

			removeQueueListener(userId);
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive'
		}
	});
};
