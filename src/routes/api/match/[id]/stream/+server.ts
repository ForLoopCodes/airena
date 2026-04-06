// Streams live match events over SSE with role-based event filtering.
// Supports reconnection replay, snapshots, heartbeats, and authenticated viewer mapping logic.
import type { RequestHandler } from './$types.js';
import type { Team } from '$lib/types/game.js';
import type { ViewerRole } from '$lib/server/match/connectionManager.js';
import { getConnectionManager } from '$lib/server/match/matchManager.js';
import { getMatch } from '$lib/server/match/matchStore.js';
import { filterEvent } from '$lib/server/match/eventFilter.js';

export const GET: RequestHandler = async ({ params, url, locals }) => {
	const matchId = params.id;
	const lastSequenceId = parseInt(url.searchParams.get('lastSequenceId') ?? '0', 10);

	const match = getMatch(matchId);
	if (!match) {
		return new Response('Match not found', { status: 404 });
	}

	let viewerRole: ViewerRole = 'spectator';
	let team: Team | null = null;
	const playerId = locals.user?.id ?? null;

	if (playerId) {
		if (match.playerA?.id === playerId) {
			viewerRole = 'playerA';
			team = 'A';
		} else if (match.playerB?.id === playerId) {
			viewerRole = 'playerB';
			team = 'B';
		}
	}

	const connId = `${matchId}_${viewerRole}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
	const connectionManager = getConnectionManager();

	const stream = new ReadableStream<string>({
		start(controller) {
			connectionManager.addConnection(matchId, connId, viewerRole, playerId, team, controller);

			controller.enqueue(': connected\n\n');

			if (match.gameState && lastSequenceId > 0) {
				const missedEvents = match.gameState.eventLog.filter((e) => e.sequenceId > lastSequenceId);
				for (const envelope of missedEvents) {
					const filtered = filterEvent(envelope, viewerRole, team);
					if (filtered) {
						const msg = `event: ${filtered.payload.type}\nid: ${filtered.sequenceId}\ndata: ${JSON.stringify(filtered)}\n\n`;
						controller.enqueue(msg);
					}
				}
			} else if (match.gameState && match.gameState.eventLog.length > 0) {
				const snapshot = buildStateSnapshot(match, viewerRole);
				if (snapshot) {
					const msg = `event: stateSnapshot\nid: 0\ndata: ${JSON.stringify(snapshot)}\n\n`;
					controller.enqueue(msg);
				}
			}

			const heartbeatInterval = setInterval(() => {
				try {
					const timestamp = Date.now();
					const heartbeat = `event: heartbeat\ndata: ${JSON.stringify({
						matchId,
						timestamp,
						sequenceId: 0,
						payload: { type: 'heartbeat', serverTimestamp: timestamp }
					})}\n\n`;
					controller.enqueue(heartbeat);
				} catch {
					clearInterval(heartbeatInterval);
				}
			}, 30000);
		},
		cancel() {
			connectionManager.removeConnection(matchId, connId);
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

function buildStateSnapshot(match: ReturnType<typeof getMatch>, viewerRole: ViewerRole) {
	if (!match?.gameState) return null;

	const state = match.gameState;
	const units = [...state.units.values()].map((u) => ({
		id: u.id,
		name: u.name,
		unitClass: u.unitClass,
		team: u.team,
		hp: u.hp,
		maxHp: u.maxHp,
		position: u.position,
		alive: u.alive,
		cooldownRemaining: state.cooldowns.get(u.id) ?? 0
	}));

	const cooldowns: Record<string, number> = {};
	for (const [id, cd] of state.cooldowns) {
		cooldowns[id] = cd;
	}

	const activeDefends: Record<string, string> = {};
	for (const [defendedId, warriorId] of state.activeDefends) {
		activeDefends[defendedId] = warriorId;
	}

	return {
		matchId: state.matchId,
		timestamp: Date.now(),
		sequenceId: 0,
		payload: {
			type: 'stateSnapshot' as const,
			round: state.round,
			map: state.map,
			units,
			towerA: { position: state.towers.A.position, hp: state.towers.A.hp },
			towerB: { position: state.towers.B.position, hp: state.towers.B.hp },
			cooldowns,
			activeDefends,
			globalRevealActive: state.globalRevealActive,
			viewerRole,
			winner: state.winner,
			lastSequenceId:
				state.eventLog.length > 0 ? state.eventLog[state.eventLog.length - 1].sequenceId : 0
		}
	};
}
