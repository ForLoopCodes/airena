import type { EventEnvelope, ServerEventType, SERVER_EVENT_TYPES } from '$lib/types/protocol.js';
import type { MatchState } from './matchState.svelte.js';

export type ConnectionStatus =
	| 'connecting'
	| 'connected'
	| 'reconnecting'
	| 'disconnected'
	| 'error';

export type MatchConnectionConfig = {
	readonly matchId: string;
	readonly role: 'player' | 'spectator';
	readonly playerId?: string;
	readonly onStatusChange?: (status: ConnectionStatus) => void;
};

const MAX_RECONNECT_ATTEMPTS = 10;
const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;

export function createMatchConnection(config: MatchConnectionConfig, matchState: MatchState) {
	let eventSource: EventSource | null = null;
	let reconnectAttempts = 0;
	let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
	let status: ConnectionStatus = 'connecting';
	let destroyed = false;

	function getStreamUrl(): string {
		const params = new URLSearchParams();
		params.set('role', config.role);
		if (config.playerId) {
			params.set('playerId', config.playerId);
		}
		if (matchState.lastSequenceId > 0) {
			params.set('lastSequenceId', String(matchState.lastSequenceId));
		}
		return `/api/match/${config.matchId}/stream?${params}`;
	}

	function connect(): void {
		if (destroyed) return;

		setStatus('connecting');
		eventSource = new EventSource(getStreamUrl());

		eventSource.onopen = () => {
			reconnectAttempts = 0;
			setStatus('connected');
		};

		eventSource.onerror = () => {
			if (destroyed) return;
			eventSource?.close();
			eventSource = null;

			if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
				setStatus('reconnecting');
				scheduleReconnect();
			} else {
				setStatus('error');
			}
		};

		// Register handlers for each event type
		const eventTypes: ServerEventType[] = [
			'matchInit',
			'roundStart',
			'turnStart',
			'turnResolve',
			'unitDeath',
			'towerDamage',
			'visibilityUpdate',
			'cooldownUpdate',
			'roundEnd',
			'matchEnd',
			'promptReveal',
			'stateSnapshot',
			'heartbeat'
		];

		for (const eventType of eventTypes) {
			eventSource.addEventListener(eventType, (event: MessageEvent) => {
				try {
					const envelope: EventEnvelope = JSON.parse(event.data);
					matchState.processEvent(envelope);
					matchState.processNextAnimation();
				} catch (err) {
					console.error(`Error processing ${eventType} event:`, err);
				}
			});
		}
	}

	function scheduleReconnect(): void {
		const backoff = Math.min(INITIAL_BACKOFF_MS * Math.pow(2, reconnectAttempts), MAX_BACKOFF_MS);
		reconnectAttempts++;

		reconnectTimeout = setTimeout(() => {
			reconnectTimeout = null;
			connect();
		}, backoff);
	}

	function setStatus(newStatus: ConnectionStatus): void {
		status = newStatus;
		config.onStatusChange?.(newStatus);
	}

	function disconnect(): void {
		destroyed = true;
		if (reconnectTimeout) {
			clearTimeout(reconnectTimeout);
			reconnectTimeout = null;
		}
		if (eventSource) {
			eventSource.close();
			eventSource = null;
		}
		setStatus('disconnected');
	}

	function getStatus(): ConnectionStatus {
		return status;
	}

	// Auto-connect
	connect();

	return {
		disconnect,
		getStatus
	};
}

// ── Lobby Connection ─────────────────────────────────────────────

export type LobbyConnectionConfig = {
	readonly matchId: string;
	readonly playerId?: string;
	readonly onEvent: (event: Record<string, unknown>) => void;
	readonly onStatusChange?: (status: ConnectionStatus) => void;
};

const LOBBY_MAX_RECONNECT_ATTEMPTS = 10;
const LOBBY_INITIAL_BACKOFF_MS = 1000;
const LOBBY_MAX_BACKOFF_MS = 15000;

export function createLobbyConnection(config: LobbyConnectionConfig) {
	let eventSource: EventSource | null = null;
	let reconnectAttempts = 0;
	let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
	let destroyed = false;

	function connect(): void {
		if (destroyed) return;

		config.onStatusChange?.('connecting');
		const params = config.playerId ? `?playerId=${config.playerId}` : '';
		eventSource = new EventSource(`/api/match/${config.matchId}/lobby-stream${params}`);

		eventSource.onopen = () => {
			reconnectAttempts = 0;
			config.onStatusChange?.('connected');
		};

		eventSource.onerror = () => {
			if (destroyed) return;
			eventSource?.close();
			eventSource = null;

			if (reconnectAttempts < LOBBY_MAX_RECONNECT_ATTEMPTS) {
				config.onStatusChange?.('reconnecting');
				scheduleReconnect();
			} else {
				config.onStatusChange?.('error');
			}
		};

		const lobbyEventTypes = [
			'lobbyPlayerJoined',
			'lobbySquadLocked',
			'lobbyReadyState',
			'lobbyCountdown',
			'lobbyMatchStarting',
			'lobbyDepositVerified',
			'lobbySync',
			'lobbyPlayerLeft',
			'lobbyClosed'
		];

		for (const eventType of lobbyEventTypes) {
			eventSource.addEventListener(eventType, (event: MessageEvent) => {
				try {
					const data = JSON.parse(event.data);
					config.onEvent(data);
				} catch (err) {
					console.error(`Error processing lobby event ${eventType}:`, err);
				}
			});
		}
	}

	function scheduleReconnect(): void {
		const backoff = Math.min(
			LOBBY_INITIAL_BACKOFF_MS * Math.pow(2, reconnectAttempts),
			LOBBY_MAX_BACKOFF_MS
		);
		reconnectAttempts++;

		reconnectTimeout = setTimeout(() => {
			reconnectTimeout = null;
			connect();
		}, backoff);
	}

	function disconnect(): void {
		destroyed = true;
		if (reconnectTimeout) {
			clearTimeout(reconnectTimeout);
			reconnectTimeout = null;
		}
		if (eventSource) {
			eventSource.close();
			eventSource = null;
		}
	}

	connect();

	return { disconnect };
}

export type MatchConnection = ReturnType<typeof createMatchConnection>;
export type LobbyConnection = ReturnType<typeof createLobbyConnection>;
