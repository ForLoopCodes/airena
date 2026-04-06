// Runs isolated test match and streams resulting events to spectators.
// Cleans up connection state after completion or stream cancellation safely.
import type { RequestHandler } from '@sveltejs/kit';
import { createConnectionManager } from '$lib/server/match/connectionManager.js';
import { createEventBroadcaster } from '$lib/server/match/eventBroadcaster.js';
import { createTestGameState, createTestActionProvider } from '$lib/server/engine/testScenario.js';
import { runMatch } from '$lib/server/engine/gameEngine.js';

export const GET: RequestHandler = () => {
	const connManager = createConnectionManager();
	const matchId = `test-${Date.now()}`;
	const { state, prompts } = createTestGameState(matchId);
	const actionProvider = createTestActionProvider();

	const stream = new ReadableStream<string>({
		start(controller) {
			const connId = `test_spectator_${Date.now()}`;
			connManager.addConnection(matchId, connId, 'spectator', null, null, controller);

			controller.enqueue(': connected\n\n');

			const broadcaster = createEventBroadcaster(matchId, connManager);

			runMatch(state, prompts, broadcaster, actionProvider)
				.then(() => {
					setTimeout(() => {
						try {
							controller.close();
						} catch { }
						connManager.cleanupMatch(matchId);
					}, 5000);
				})
				.catch((err) => {
					console.error('Test match error:', err);
					try {
						controller.close();
					} catch { }
					connManager.cleanupMatch(matchId);
				});
		},
		cancel() {
			connManager.cleanupMatch(matchId);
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
