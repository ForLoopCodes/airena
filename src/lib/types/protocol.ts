// Defines network protocol types for match events, lobbies, and requests.
// Includes event envelopes, payload unions, action results, and type guards.
import type {
	Position,
	Direction,
	Team,
	UnitClass,
	ClientUnit,
	TowerState,
	TerrainType,
	MapState
} from './game.js';

export type EventEnvelope = {
	readonly matchId: string;
	readonly timestamp: number;
	readonly sequenceId: number;
	readonly payload: ServerEvent;
};

export type ServerEvent =
	| MatchInitEvent
	| RoundStartEvent
	| TurnStartEvent
	| TurnResolveEvent
	| UnitDeathEvent
	| TowerDamageEvent
	| VisibilityUpdateEvent
	| CooldownUpdateEvent
	| RoundEndEvent
	| MatchEndEvent
	| PromptRevealEvent
	| StateSnapshotEvent
	| HeartbeatEvent;

export type MatchInitEvent = {
	readonly type: 'matchInit';
	readonly map: MapState;
	readonly unitsA: readonly ClientUnit[];
	readonly unitsB: readonly ClientUnit[];
	readonly towerA: TowerState;
	readonly towerB: TowerState;
	readonly turnOrder: readonly string[];
	readonly viewerRole: 'playerA' | 'playerB' | 'spectator';
	readonly matchSeed: number;
	readonly maxRounds: number;
};

export type RoundStartEvent = {
	readonly type: 'roundStart';
	readonly round: number;
	readonly turnOrder: readonly string[];
	readonly aliveUnits: readonly string[];
};

export type TurnStartEvent = {
	readonly type: 'turnStart';
	readonly unitId: string;
	readonly unitClass: UnitClass;
	readonly team: Team;
	readonly position: Position;
	readonly hp: number;
};

export type TurnResolveEvent = {
	readonly type: 'turnResolve';
	readonly unitId: string;
	readonly action: ResolvedAction;
	readonly llmResponseTimeMs: number;
	readonly tokensUsed: number;
	readonly reasoningTokens?: number;
	readonly model: string;
	readonly wasInvalid: boolean;
	readonly rawLlmResponse?: string;
	readonly thinkingContent?: string;
	readonly scratchpadContent?: string;
	readonly attemptCount?: number;
	readonly lastError?: string;
	readonly toolRoundCount?: number;
	readonly timeoutOccurred?: boolean;
	readonly fallbackAction?: string;
	readonly invalidReason?: string;
	readonly commitment?: string;
};

export type UnitDeathEvent = {
	readonly type: 'unitDeath';
	readonly unitId: string;
	readonly killerUnitId: string | null;
	readonly position: Position;
};

export type TowerDamageEvent = {
	readonly type: 'towerDamage';
	readonly tower: Team;
	readonly damage: number;
	readonly hpAfter: number;
	readonly attackerUnitId: string;
};

export type VisibilityUpdateEvent = {
	readonly type: 'visibilityUpdate';
	readonly visibleTiles: readonly Position[];
	readonly visibleEnemies: readonly ClientUnit[];
};

export type CooldownUpdateEvent = {
	readonly type: 'cooldownUpdate';
	readonly unitId: string;
	readonly cooldownRemaining: number;
};

export type RoundEndEvent = {
	readonly type: 'roundEnd';
	readonly round: number;
	readonly towerAHp: number;
	readonly towerBHp: number;
	readonly roundSummary: RoundSummary;
};

export type RoundSummary = {
	readonly damageDealtA: number;
	readonly damageDealtB: number;
	readonly unitsKilledA: number;
	readonly unitsKilledB: number;
	readonly abilitiesUsedA: number;
	readonly abilitiesUsedB: number;
};

export type MoneyMatchResult = {
	readonly betAmountLamports: number;
	readonly totalPotLamports: number;
	readonly winnerPayoutLamports: number;
	readonly devFeeLamports: number;
	readonly payoutTxSignature: string | null;
};

export type MatchEndEvent = {
	readonly type: 'matchEnd';
	readonly winner: Team | 'draw';
	readonly winCondition:
		| 'tower_destroyed'
		| 'timeout_tower_hp'
		| 'timeout_unit_hp'
		| 'draw'
		| 'forfeit';
	readonly finalState: FinalMatchState;
	readonly efficiencyA: number;
	readonly efficiencyB: number;
	readonly ratingChangeA: number;
	readonly ratingChangeB: number;
	readonly moneymatch?: MoneyMatchResult;
};

export type FinalMatchState = {
	readonly towerAHp: number;
	readonly towerBHp: number;
	readonly survivingUnitsA: readonly ClientUnit[];
	readonly survivingUnitsB: readonly ClientUnit[];
	readonly totalRounds: number;
};

export type PromptRevealEvent = {
	readonly type: 'promptReveal';
	readonly prompts: Record<string, string>;
};

export type StateSnapshotEvent = {
	readonly type: 'stateSnapshot';
	readonly round: number;
	readonly map: MapState;
	readonly units: readonly ClientUnit[];
	readonly towerA: TowerState;
	readonly towerB: TowerState;
	readonly cooldowns: Record<string, number>;
	readonly activeDefends: Record<string, string>;
	readonly globalRevealActive: { A: boolean; B: boolean };
	readonly viewerRole: 'playerA' | 'playerB' | 'spectator';
	readonly winner: Team | 'draw' | null;
	readonly lastSequenceId: number;
};

export type HeartbeatEvent = {
	readonly type: 'heartbeat';
	readonly serverTimestamp: number;
};

export type ResolvedAction =
	| ResolvedMove
	| ResolvedAttack
	| ResolvedDefend
	| ResolvedPierce
	| ResolvedRain
	| ResolvedHeal
	| ResolvedReveal
	| ResolvedWait;

export type ResolvedMove = {
	readonly kind: 'move';
	readonly path: readonly Position[];
	readonly from: Position;
	readonly to: Position;
	readonly terrainEffects: readonly TerrainEffect[];
};

export type TerrainEffect = {
	readonly position: Position;
	readonly effect: 'climb' | 'drop_damage';
	readonly damage?: number;
};

export type ResolvedAttack = {
	readonly kind: 'attack';
	readonly targetId: string;
	readonly damage: number;
	readonly targetHpAfter: number;
	readonly targetDied: boolean;
	readonly wasDefendRedirected: boolean;
	readonly actualTargetId?: string;
};

export type ResolvedDefend = {
	readonly kind: 'defend';
	readonly targetAllyId: string;
};

export type ResolvedPierce = {
	readonly kind: 'pierce';
	readonly direction: Direction;
	readonly from: Position;
	readonly to: Position;
	readonly path: readonly Position[];
	readonly hitEnemy: boolean;
	readonly hitEnemyId?: string;
	readonly damage?: number;
	readonly targetHpAfter?: number;
	readonly targetDied?: boolean;
};

export type ResolvedRain = {
	readonly kind: 'rain';
	readonly targetTile: Position;
	readonly hits: readonly RainHit[];
};

export type RainHit = {
	readonly targetId: string;
	readonly damage: number;
	readonly hpAfter: number;
	readonly died: boolean;
	readonly isFriendlyFire: boolean;
};

export type ResolvedHeal = {
	readonly kind: 'heal';
	readonly targetAllyId: string;
	readonly healAmount: number;
	readonly targetHpAfter: number;
};

export type ResolvedReveal = {
	readonly kind: 'reveal';
	readonly revealedEnemies: readonly RevealedEnemy[];
};

export type RevealedEnemy = {
	readonly id: string;
	readonly position: Position;
	readonly hp: number;
	readonly unitClass: UnitClass;
};

export type WaitReason = 'intentional' | 'invalid_action' | 'llm_timeout' | 'llm_error';

export type ResolvedWait = {
	readonly kind: 'wait';
	readonly reason: WaitReason;
};

export type LobbyEvent =
	| LobbyPlayerJoinedEvent
	| LobbySquadLockedEvent
	| LobbyReadyStateEvent
	| LobbyCountdownEvent
	| LobbyMatchStartingEvent
	| LobbyDepositVerifiedEvent
	| LobbyFundingCountdownEvent
	| LobbyPlayerLeftEvent
	| LobbyClosedEvent
	| LobbySyncEvent;

export type LobbyPlayerLeftEvent = {
	readonly type: 'lobbyPlayerLeft';
	readonly playerId: string;
	readonly slot: Team;
};

export type LobbyClosedEvent = {
	readonly type: 'lobbyClosed';
	readonly reason: 'hostLeft' | 'staleCleanup' | 'fundingExpired';
};

export type LobbyFundingCountdownEvent = {
	readonly type: 'lobbyFundingCountdown';
	readonly secondsRemaining: number;
};

export type LobbyDepositVerifiedEvent = {
	readonly type: 'lobbyDepositVerified';
	readonly slot: Team;
	readonly escrowStatus: string;
	readonly txSignature: string;
};

export type LobbyMoneyMatchInfo = {
	readonly betAmountLamports: number;
	readonly escrowStatus: string;
	readonly escrowAddress: string;
	readonly playerADeposited: boolean;
	readonly playerBDeposited: boolean;
	readonly playerATxSignature: string | null;
	readonly playerBTxSignature: string | null;
	readonly fundingDeadlineIso: string | null;
};

export type LobbySyncEvent = {
	readonly type: 'lobbySync';
	readonly matchId: string;
	readonly phase: 'lobby' | 'running' | 'finished';
	readonly playerA: {
		readonly displayName: string;
		readonly squadLocked: boolean;
		readonly ready: boolean;
	} | null;
	readonly playerB: {
		readonly displayName: string;
		readonly squadLocked: boolean;
		readonly ready: boolean;
	} | null;
	readonly moneymatch?: LobbyMoneyMatchInfo;
};

export type LobbyPlayerJoinedEvent = {
	readonly type: 'lobbyPlayerJoined';
	readonly playerId: string;
	readonly displayName: string;
	readonly slot: Team;
};

export type LobbySquadLockedEvent = {
	readonly type: 'lobbySquadLocked';
	readonly playerId: string;
	readonly unitSummaries: readonly UnitLobbyInfo[];
};

export type LobbyReadyStateEvent = {
	readonly type: 'lobbyReadyState';
	readonly playerA: boolean;
	readonly playerB: boolean;
};

export type LobbyCountdownEvent = {
	readonly type: 'lobbyCountdown';
	readonly secondsRemaining: number;
};

export type LobbyMatchStartingEvent = {
	readonly type: 'lobbyMatchStarting';
	readonly matchId: string;
};

export type UnitLobbyInfo = {
	readonly unitClass: UnitClass;
	readonly model: string;
	readonly name: string;
};

export type SquadSelectionRequest = {
	readonly openrouterApiKey?: string;
	readonly saveApiKey?: boolean;
	readonly reasoningEffort?: import('./game.js').ReasoningEffort;
	readonly teamObjective?: string;
	readonly units: readonly {
		readonly slotIndex: number;
		readonly unitClass: UnitClass;
		readonly prompt: string;
		readonly name: string;
		readonly model: string;
		readonly temperature: number;
		readonly maxTokens: number;
		readonly unitSlotId?: string;
	}[];
};

export type ReadyRequest = {
	readonly ready: boolean;
};

export function isServerEvent(event: ServerEvent): event is ServerEvent {
	return 'type' in event;
}

export const SERVER_EVENT_TYPES = [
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
] as const;

export type ServerEventType = (typeof SERVER_EVENT_TYPES)[number];
