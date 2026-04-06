// Streams lobby synchronization events for players waiting before match start.
// Maintains heartbeat keep-alives and cleans stream registrations on disconnect events.
import type { RequestHandler } from './$types.js';
import {
	addLobbyStream,
	removeLobbyStream,
	getLobbyState,
	startGraceTimer,
	cancelGraceTimer
} from '$lib/server/match/matchManager.js';

export const GET: RequestHandler = async ({ params, url }) => {
	const matchId = params.id;
	const playerId = url.searchParams.get('playerId');
	let controllerRef: ReadableStreamDefaultController<string> | null = null;
	let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

	const stream = new ReadableStream<string>({
		start(controller) {
			controllerRef = controller;
			addLobbyStream(matchId, controller);

			if (playerId) {
				cancelGraceTimer(matchId, playerId);
			}

			controller.enqueue(': connected\n\n');

			const syncEvent = getLobbyState(matchId);
			if (syncEvent) {
				controller.enqueue(`event: lobbySync\ndata: ${JSON.stringify(syncEvent)}\n\n`);
			}

			heartbeatInterval = setInterval(() => {
				try {
					controller.enqueue(': heartbeat\n\n');
				} catch {
					if (heartbeatInterval) {
						clearInterval(heartbeatInterval);
						heartbeatInterval = null;
					}
				}
			}, 15000);
		},
		cancel() {
			if (heartbeatInterval) {
				clearInterval(heartbeatInterval);
				heartbeatInterval = null;
			}
			if (controllerRef) {
				removeLobbyStream(matchId, controllerRef);
				controllerRef = null;
			}
			if (playerId) {
				startGraceTimer(matchId, playerId);
			}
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
