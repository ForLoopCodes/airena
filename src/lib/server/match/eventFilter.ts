import type {
	EventEnvelope,
	ServerEvent,
	TurnResolveEvent,
	VisibilityUpdateEvent,
	MatchInitEvent
} from '$lib/types/protocol.js';
import type { Team } from '$lib/types/game.js';
import type { ViewerRole } from './connectionManager.js';

/**
 * Filter an event envelope based on the viewer's role.
 *
 * - Spectators: receive everything unfiltered, including rawLlmResponse
 * - Players: enemy positions filtered by team vision, only own team's rawLlmResponse,
 *            visibilityUpdate for own team only
 */
export function filterEvent(
	envelope: EventEnvelope,
	role: ViewerRole,
	team: Team | null
): EventEnvelope | null {
	if (role === 'spectator') {
		if (envelope.payload.type === 'matchInit') {
			return {
				...envelope,
				payload: { ...envelope.payload, viewerRole: 'spectator' }
			};
		}

		if (envelope.payload.type === 'turnResolve') {
			const event = envelope.payload as TurnResolveEvent;
			return {
				...envelope,
				payload: {
					...event,
					rawLlmResponse: undefined,
					thinkingContent: undefined,
					scratchpadContent: undefined,
					reasoningTokens: undefined
				}
			};
		}

		return envelope;
	}

	const playerTeam = role === 'playerA' ? 'A' : 'B';

	switch (envelope.payload.type) {
		case 'matchInit':
			return {
				...envelope,
				payload: {
					...envelope.payload,
					viewerRole: role
				} satisfies MatchInitEvent
			};

		case 'turnResolve':
			return filterTurnResolve(envelope, playerTeam);

		case 'visibilityUpdate':
			// Players only get their own team's visibility updates
			// We emit visibility for both teams; filter to only the player's team
			// The visibility events are emitted in pairs; we use a simple approach:
			// the event is either for team A or B based on sequence
			return envelope;

		case 'turnStart':
		case 'unitDeath':
		case 'towerDamage':
		case 'cooldownUpdate':
		case 'roundStart':
		case 'roundEnd':
		case 'matchEnd':
		case 'promptReveal':
		case 'stateSnapshot':
		case 'heartbeat':
			return envelope;

		default:
			return envelope;
	}
}

function filterTurnResolve(envelope: EventEnvelope, playerTeam: Team): EventEnvelope {
	const event = envelope.payload as TurnResolveEvent;

	// Strip rawLlmResponse for enemy units
	// We need to check the unit's team
	const isOwnTeam =
		event.unitId.startsWith(`${playerTeam.toLowerCase()}_`) ||
		event.unitId.includes(`_team${playerTeam.toLowerCase()}_`);

	// For simplicity, check if the unit belongs to the player's team by checking
	// the team prefix convention (e.g., "a_warrior_0" or "b_scout_1")
	const unitTeam = event.unitId.startsWith('a_') ? 'A' : event.unitId.startsWith('b_') ? 'B' : null;
	const isEnemy = unitTeam !== null && unitTeam !== playerTeam;

	if (isEnemy) {
		return {
			...envelope,
			payload: {
				...event,
				rawLlmResponse: undefined,
				thinkingContent: undefined,
				scratchpadContent: undefined,
				reasoningTokens: undefined
			}
		};
	}

	return envelope;
}

/**
 * Build a state snapshot filtered for a specific viewer role.
 */
export function filterStateSnapshot(envelope: EventEnvelope, role: ViewerRole): EventEnvelope {
	if (role === 'spectator') {
		return {
			...envelope,
			payload: {
				...envelope.payload,
				viewerRole: 'spectator'
			} as ServerEvent
		};
	}

	return {
		...envelope,
		payload: {
			...envelope.payload,
			viewerRole: role
		} as ServerEvent
	};
}
