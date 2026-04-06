// Replays deterministic tutorial scenario and records emitted event envelopes locally.
// Returns captured events as JSON for debugging and dataset generation.
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import type { EventEnvelope } from '$lib/types/protocol.js';
import type { EventBroadcaster } from '$lib/server/match/eventBroadcaster.js';
import { createTestGameState, createTestActionProvider } from '$lib/server/engine/testScenario.js';
import { runMatch } from '$lib/server/engine/gameEngine.js';

export const GET: RequestHandler = async () => {
	const { state, prompts } = createTestGameState('tutorial-record');
	const actionProvider = createTestActionProvider();

	const events: EventEnvelope[] = [];

	const broadcaster: EventBroadcaster = {
		broadcast(envelope: EventEnvelope) {
			events.push(envelope);
		},
		sendToConnection() { }
	};

	await runMatch(state, prompts, broadcaster, actionProvider);

	return json(events);
};
