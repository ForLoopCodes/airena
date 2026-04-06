import type { GameState, Team, UnitLlmConfig, MutableUnit, MapState, MatchType } from '$lib/types/game.js';
import type { EventEnvelope, SquadSelectionRequest } from '$lib/types/protocol.js';
import { BASE_STATS, positionKey, TOWER_MAX_HP } from '$lib/types/game.js';
import { generateMap, getSpawnPositions } from '../engine/mapGenerator.js';
import { loadMatchMemories } from '../memory/unitMemory.js';
import { env } from '$env/dynamic/private';
import { FREE_MODEL } from '$lib/utils/models.js';

export type MatchPhase = 'lobby' | 'running' | 'finished';

export type EscrowStatus = 'awaiting_deposits' | 'funded' | 'paid_out' | 'refunded' | 'cancelled';

export type DepositInfo = {
	verified: boolean;
	txSignature: string | null;
	walletAddress: string | null;
};

export type MatchLobbyState = {
	readonly matchId: string;
	readonly matchType: MatchType;
	phase: MatchPhase;
	readonly createdAt: number;
	readonly matchSeed: number;
	playerA: {
		id: string;
		displayName: string;
		squad: SquadSelectionRequest | null;
		ready: boolean;
	} | null;
	playerB: {
		id: string;
		displayName: string;
		squad: SquadSelectionRequest | null;
		ready: boolean;
	} | null;
	gameState: GameState | null;
	prompts: Map<string, string>;
	// Moneymatch fields
	readonly isMoneymatch: boolean;
	readonly betAmountLamports: bigint | null;
	escrowStatus: EscrowStatus | null;
	deposits: {
		playerA: DepositInfo;
		playerB: DepositInfo;
	};
	// Ranked matches have a funding deadline (ms since epoch)
	fundingDeadline: number | null;
};

const matches = new Map<string, MatchLobbyState>();

const DEFAULT_DEPOSITS: MatchLobbyState['deposits'] = {
	playerA: { verified: false, txSignature: null, walletAddress: null },
	playerB: { verified: false, txSignature: null, walletAddress: null }
};

export function createMatch(
	matchId: string,
	playerId: string,
	displayName: string
): MatchLobbyState {
	const seed = Math.floor(Math.random() * 2147483647);
	const match: MatchLobbyState = {
		matchId,
		matchType: 'casual',
		phase: 'lobby',
		createdAt: Date.now(),
		matchSeed: seed,
		playerA: { id: playerId, displayName, squad: null, ready: false },
		playerB: null,
		gameState: null,
		prompts: new Map(),
		isMoneymatch: false,
		betAmountLamports: null,
		escrowStatus: null,
		deposits: { ...DEFAULT_DEPOSITS },
		fundingDeadline: null
	};
	matches.set(matchId, match);
	return match;
}

export function createMoneymatch(
	matchId: string,
	playerId: string,
	displayName: string,
	betAmountLamports: bigint,
	walletAddress: string
): MatchLobbyState {
	const seed = Math.floor(Math.random() * 2147483647);
	const match: MatchLobbyState = {
		matchId,
		matchType: 'moneymatch',
		phase: 'lobby',
		createdAt: Date.now(),
		matchSeed: seed,
		playerA: { id: playerId, displayName, squad: null, ready: false },
		playerB: null,
		gameState: null,
		prompts: new Map(),
		isMoneymatch: true,
		betAmountLamports,
		escrowStatus: 'awaiting_deposits',
		deposits: {
			playerA: { verified: false, txSignature: null, walletAddress },
			playerB: { verified: false, txSignature: null, walletAddress: null }
		},
		fundingDeadline: null
	};
	matches.set(matchId, match);
	return match;
}

const RANKED_BET_LAMPORTS = BigInt(100_000_000); // 0.1 SOL

export function createRankedMatch(
	matchId: string,
	playerAId: string,
	playerAName: string,
	playerAWallet: string,
	playerBId: string,
	playerBName: string,
	playerBWallet: string
): MatchLobbyState {
	const seed = Math.floor(Math.random() * 2147483647);
	const match: MatchLobbyState = {
		matchId,
		matchType: 'ranked',
		phase: 'lobby',
		createdAt: Date.now(),
		matchSeed: seed,
		playerA: { id: playerAId, displayName: playerAName, squad: null, ready: false },
		playerB: { id: playerBId, displayName: playerBName, squad: null, ready: false },
		gameState: null,
		prompts: new Map(),
		isMoneymatch: true,
		betAmountLamports: RANKED_BET_LAMPORTS,
		escrowStatus: 'awaiting_deposits',
		deposits: {
			playerA: { verified: false, txSignature: null, walletAddress: playerAWallet },
			playerB: { verified: false, txSignature: null, walletAddress: playerBWallet }
		},
		fundingDeadline: Date.now() + 60_000 // 60 seconds to fund
	};
	matches.set(matchId, match);
	return match;
}

export { RANKED_BET_LAMPORTS };

export function getMatch(matchId: string): MatchLobbyState | undefined {
	return matches.get(matchId);
}

export function joinMatch(
	matchId: string,
	playerId: string,
	displayName: string
): MatchLobbyState | null {
	const match = matches.get(matchId);
	if (!match || match.phase !== 'lobby') return null;
	if (match.playerB !== null) return null;
	match.playerB = { id: playerId, displayName, squad: null, ready: false };
	return match;
}

export function submitSquad(
	matchId: string,
	playerId: string,
	squad: SquadSelectionRequest
): boolean {
	const match = matches.get(matchId);
	if (!match || match.phase !== 'lobby') return false;

	const player = getPlayer(match, playerId);
	if (!player) return false;

	player.squad = squad;
	return true;
}

export function setReady(matchId: string, playerId: string, ready: boolean): boolean {
	const match = matches.get(matchId);
	if (!match || match.phase !== 'lobby') return false;

	const player = getPlayer(match, playerId);
	if (!player) return false;

	player.ready = ready;
	return true;
}

export function canStartMatch(matchId: string): boolean {
	const match = matches.get(matchId);
	if (!match) return false;

	const baseReady =
		match.phase === 'lobby' &&
		match.playerA !== null &&
		match.playerB !== null &&
		match.playerA.squad !== null &&
		match.playerB.squad !== null &&
		match.playerA.ready &&
		match.playerB.ready;

	if (!baseReady) return false;

	// Moneymatches require both deposits funded
	if (match.isMoneymatch) {
		return match.escrowStatus === 'funded';
	}

	return true;
}

function resolveApiKey(squad: SquadSelectionRequest): string {
	if (squad.openrouterApiKey) return squad.openrouterApiKey;
	const allFreeModel = squad.units.every((u) => u.model === FREE_MODEL);
	if (allFreeModel) return env.OPENROUTER_API_KEY ?? '';
	return '';
}

export async function initializeGameState(matchId: string): Promise<GameState | null> {
	const match = matches.get(matchId);
	if (!match || !match.playerA?.squad || !match.playerB?.squad) return null;

	const map = generateMap(match.matchSeed);
	const occupiedPositions = new Set<string>([positionKey(map.towerA), positionKey(map.towerB)]);

	// Spawn positions
	const spawnsA = getSpawnPositions(map.towerA, 5, map, occupiedPositions);
	const spawnsB = getSpawnPositions(map.towerB, 5, map, occupiedPositions);

	// Create units
	const units = new Map<string, MutableUnit>();
	const unitConfigs = new Map<string, UnitLlmConfig>();
	const prompts = new Map<string, string>();
	const unitSlotMapping = new Map<string, string>();

	for (const [team, squad, spawns] of [
		['A', match.playerA.squad, spawnsA],
		['B', match.playerB.squad, spawnsB]
	] as const) {
		for (let i = 0; i < squad.units.length; i++) {
			const unitSpec = squad.units[i];
			const stats = BASE_STATS[unitSpec.unitClass];
			const unitId = `${team.toLowerCase()}_${unitSpec.unitClass}_${i}`;

			units.set(unitId, {
				id: unitId,
				name: unitSpec.name,
				unitClass: unitSpec.unitClass,
				team,
				slotIndex: unitSpec.slotIndex,
				hp: stats.hp,
				maxHp: stats.maxHp,
				position: spawns[i],
				moveSpeed: stats.moveSpeed,
				damage: stats.damage,
				attackRange: stats.attackRange,
				speed: stats.speed,
				visionRange: stats.visionRange,
				alive: true
			});

			unitConfigs.set(unitId, {
				model: unitSpec.model,
				temperature: unitSpec.temperature,
				maxTokens: unitSpec.maxTokens,
				reasoningEffort: squad.reasoningEffort
			});

			prompts.set(unitId, unitSpec.prompt);
			if (unitSpec.unitSlotId) unitSlotMapping.set(unitId, unitSpec.unitSlotId);
		}
	}

	const gameState: GameState = {
		matchId,
		matchType: match.matchType,
		matchSeed: match.matchSeed,
		map,
		teams: {
			A: {
				playerId: match.playerA.id,
				apiKey: resolveApiKey(match.playerA.squad)
			},
			B: {
				playerId: match.playerB.id,
				apiKey: resolveApiKey(match.playerB.squad)
			}
		},
		units,
		unitConfigs,
		unitMemories: await loadMatchMemories(unitSlotMapping),
		towers: {
			A: { position: map.towerA, hp: TOWER_MAX_HP },
			B: { position: map.towerB, hp: TOWER_MAX_HP }
		},
		round: 0,
		activeDefends: new Map(),
		globalRevealActive: { A: false, B: false },
		cooldowns: new Map(),
		recentEvents: new Map(),
		eventLog: [],
		winner: null,
		enemyActionLog: new Map(),
		invalidResponsePatterns: new Map(),
		enemyActionTransitions: new Map(),
		deathLessons: new Map([
			['A', []],
			['B', []]
		]),
		teamChat: new Map([
			['A', []],
			['B', []]
		]),
		crossGameLessons: new Map([
			['A', []],
			['B', []]
		]),
		teamObjectives: new Map([
			['A', match.playerA.squad.teamObjective?.trim() || 'Destroy enemy tower'],
			['B', match.playerB.squad.teamObjective?.trim() || 'Destroy enemy tower']
		]),
		unitSlotMapping: new Map(unitSlotMapping),
		unitPlans: new Map(),
		teamCommitments: new Map(),
		scratchpads: new Map(),
		strategyProfiles: new Map([
			['A', { style: 'balanced', notes: [] }],
			['B', { style: 'balanced', notes: [] }]
		])
	};

	match.gameState = gameState;
	match.prompts = prompts;
	match.phase = 'running';
	return gameState;
}

export function removePlayerFromMatch(
	matchId: string,
	playerId: string
): { removed: boolean; matchDeleted: boolean; removedSlot: 'A' | 'B' | null } {
	const match = matches.get(matchId);
	if (!match || match.phase !== 'lobby') {
		return { removed: false, matchDeleted: false, removedSlot: null };
	}

	if (match.isMoneymatch && match.escrowStatus === 'funded') {
		return { removed: false, matchDeleted: false, removedSlot: null };
	}

	if (match.playerA?.id === playerId) {
		matches.delete(matchId);
		return { removed: true, matchDeleted: true, removedSlot: 'A' };
	}

	if (match.playerB?.id === playerId) {
		match.playerB = null;
		return { removed: true, matchDeleted: false, removedSlot: 'B' };
	}

	return { removed: false, matchDeleted: false, removedSlot: null };
}

export function deleteMatch(matchId: string): void {
	matches.delete(matchId);
}

export function listMatches(): MatchLobbyState[] {
	return [...matches.values()];
}

export function findActiveMatchForPlayer(playerId: string): MatchLobbyState | undefined {
	for (const match of matches.values()) {
		if (match.phase !== 'lobby' && match.phase !== 'running') continue;
		if (match.playerA?.id === playerId || match.playerB?.id === playerId) {
			return match;
		}
	}
	return undefined;
}

function getPlayer(match: MatchLobbyState, playerId: string) {
	if (match.playerA?.id === playerId) return match.playerA;
	if (match.playerB?.id === playerId) return match.playerB;
	return null;
}
