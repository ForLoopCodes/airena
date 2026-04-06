import type { Team } from '$lib/types/game.js';

export type ViewerRole = 'playerA' | 'playerB' | 'spectator';

export type Connection = {
	readonly id: string;
	readonly role: ViewerRole;
	readonly playerId: string | null;
	readonly team: Team | null;
	readonly controller: ReadableStreamDefaultController<string>;
	lastSequenceId: number;
};

export function createConnectionManager() {
	const connections = new Map<string, Map<string, Connection>>();

	function getMatchConnections(matchId: string): Map<string, Connection> {
		let conns = connections.get(matchId);
		if (!conns) {
			conns = new Map();
			connections.set(matchId, conns);
		}
		return conns;
	}

	function addConnection(
		matchId: string,
		connId: string,
		role: ViewerRole,
		playerId: string | null,
		team: Team | null,
		controller: ReadableStreamDefaultController<string>
	): void {
		const conns = getMatchConnections(matchId);
		conns.set(connId, {
			id: connId,
			role,
			playerId,
			team,
			controller,
			lastSequenceId: 0
		});
	}

	function removeConnection(matchId: string, connId: string): void {
		const conns = connections.get(matchId);
		if (conns) {
			conns.delete(connId);
			if (conns.size === 0) {
				connections.delete(matchId);
			}
		}
	}

	function getConnections(matchId: string): Connection[] {
		const conns = connections.get(matchId);
		return conns ? [...conns.values()] : [];
	}

	function cleanupMatch(matchId: string): void {
		const conns = connections.get(matchId);
		if (conns) {
			for (const conn of conns.values()) {
				try {
					conn.controller.close();
				} catch {
					// Already closed
				}
			}
			connections.delete(matchId);
		}
	}

	return {
		addConnection,
		removeConnection,
		getConnections,
		cleanupMatch
	};
}

export type ConnectionManager = ReturnType<typeof createConnectionManager>;
