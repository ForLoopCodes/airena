import type { EventEnvelope } from '$lib/types/protocol.js';
import type { ConnectionManager, Connection } from './connectionManager.js';
import { filterEvent } from './eventFilter.js';

export type EventBroadcaster = {
	broadcast: (envelope: EventEnvelope) => void;
	sendToConnection: (connId: string, envelope: EventEnvelope) => void;
};

export function createEventBroadcaster(
	matchId: string,
	connectionManager: ConnectionManager
): EventBroadcaster {
	function broadcast(envelope: EventEnvelope): void {
		const connections = connectionManager.getConnections(matchId);

		for (const conn of connections) {
			const filtered = filterEvent(envelope, conn.role, conn.team);
			if (!filtered) continue;

			sendSSE(conn, filtered);
			conn.lastSequenceId = envelope.sequenceId;
		}
	}

	function sendToConnection(connId: string, envelope: EventEnvelope): void {
		const connections = connectionManager.getConnections(matchId);
		const conn = connections.find((c) => c.id === connId);
		if (!conn) return;

		const filtered = filterEvent(envelope, conn.role, conn.team);
		if (!filtered) return;

		sendSSE(conn, filtered);
		conn.lastSequenceId = envelope.sequenceId;
	}

	return { broadcast, sendToConnection };
}

function sendSSE(conn: Connection, envelope: EventEnvelope): void {
	try {
		const eventType = envelope.payload.type;
		const data = JSON.stringify(envelope);
		const message = `event: ${eventType}\nid: ${envelope.sequenceId}\ndata: ${data}\n\n`;
		conn.controller.enqueue(message);
	} catch {
		// Connection closed or errored — will be cleaned up
	}
}

/**
 * Format an SSE comment for keep-alive.
 */
export function formatHeartbeat(matchId: string, sequenceId: number): string {
	const envelope: EventEnvelope = {
		matchId,
		timestamp: Date.now(),
		sequenceId,
		payload: {
			type: 'heartbeat',
			serverTimestamp: Date.now()
		}
	};
	return `event: heartbeat\nid: ${sequenceId}\ndata: ${JSON.stringify(envelope)}\n\n`;
}
