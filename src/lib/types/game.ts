// Declares core game domain types, constants, and geometry helpers shared.
// Provides unit stats, map structures, action contracts, and utility math.

export type Position = readonly [x: number, y: number];

export type Direction = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export const DIRECTIONS: Record<Direction, Position> = {
	N: [0, -1],
	NE: [1, -1],
	E: [1, 0],
	SE: [1, 1],
	S: [0, 1],
	SW: [-1, 1],
	W: [-1, 0],
	NW: [-1, -1]
} as const;

export type Team = 'A' | 'B';

export type TerrainType = 'grass' | 'elevation' | 'stairs' | 'bush' | 'rock' | 'tree';

export type TerrainTile = {
	readonly terrain: TerrainType;
	readonly elevation: number;
};

export type MapState = {
	readonly width: number;
	readonly height: number;
	readonly tiles: readonly (readonly TerrainTile[])[];
	readonly towerA: Position;
	readonly towerB: Position;
};

export type UnitClass = 'warrior' | 'lancer' | 'archer' | 'monk' | 'scout';

export type UnitStats = {
	readonly hp: number;
	readonly maxHp: number;
	readonly moveSpeed: number;
	readonly damage: number;
	readonly attackRange: number;
	readonly speed: number;
	readonly visionRange: number;
};

export const BASE_STATS: Record<UnitClass, UnitStats> = {
	warrior: {
		hp: 80,
		maxHp: 80,
		moveSpeed: 4,
		damage: 20,
		attackRange: 1,
		speed: 4,
		visionRange: 5
	},
	lancer: { hp: 50, maxHp: 50, moveSpeed: 5, damage: 25, attackRange: 1, speed: 5, visionRange: 5 },
	archer: { hp: 35, maxHp: 35, moveSpeed: 4, damage: 15, attackRange: 4, speed: 4, visionRange: 5 },
	monk: { hp: 40, maxHp: 40, moveSpeed: 4, damage: 8, attackRange: 1, speed: 4, visionRange: 5 },
	scout: { hp: 30, maxHp: 30, moveSpeed: 7, damage: 10, attackRange: 1, speed: 7, visionRange: 5 }
} as const;

export type MutableUnit = {
	readonly id: string;
	readonly name: string;
	readonly unitClass: UnitClass;
	readonly team: Team;
	readonly slotIndex: number;
	hp: number;
	readonly maxHp: number;
	position: Position;
	readonly moveSpeed: number;
	readonly damage: number;
	readonly attackRange: number;
	readonly speed: number;
	readonly visionRange: number;
	alive: boolean;
};

export type ClientUnit = {
	readonly id: string;
	readonly name: string;
	readonly unitClass: UnitClass;
	readonly team: Team;
	readonly hp: number;
	readonly maxHp: number;
	readonly position: Position;
	readonly alive: boolean;
	readonly cooldownRemaining: number;
};

export type TowerState = {
	readonly position: Position;
	hp: number;
};

export const TOWER_MAX_HP = 100;
export const TOWER_VISION_RANGE = 2;

export type ReasoningEffort = 'xhigh' | 'high' | 'medium' | 'low' | 'minimal' | 'none';

export type UnitLlmConfig = {
	readonly model: string;
	readonly temperature: number;
	readonly maxTokens: number;
	readonly reasoningEffort?: ReasoningEffort;
};

export type UnitMemoryEntry = {
	readonly matchId: string;
	readonly round: number;
	readonly event: 'death' | 'victory' | 'note' | 'lesson';
	readonly content: string;
	readonly createdAt: string;
	readonly tags?: string[];
	readonly embedding?: number[];
	readonly context?: {
		readonly enemyComp?: string;
		readonly mapShape?: string;
		readonly matchType?: string;
	};
};

export type TeamStrategyProfile = {
	readonly style: string;
	readonly notes: string[];
};

export const MAP_SIZE = 32;
export const MAX_ROUNDS = 10;
export const MIN_TOWER_DISTANCE = 30;
export const TOWER_CLEAR_RADIUS = 3;
export const UNITS_PER_TEAM = 5;
export const MAX_PROMPT_LENGTH = 3000;
export const DEFAULT_TURN_TIMEOUT_MS = 10_000;
export const MAX_SCRATCHPAD_LENGTH = 500;

export const COOLDOWNS: Record<string, number> = {
	pierce: 3,
	rain: 3,
	reveal: 3,
	heal: 2
} as const;

export const ELEVATION_DAMAGE_REDUCTION = 0.9;
export const DROP_DAMAGE = 5;
export const PIERCE_DAMAGE = 30;
export const RAIN_DAMAGE = 10;
export const HEAL_AMOUNT = 25;
export const DEFEND_RANGE = 2;

export type MoveAction = {
	readonly action: 'move';
	readonly target: Position;
};

export type AttackAction = {
	readonly action: 'attack';
	readonly target: string;
};

export type AbilityAction = {
	readonly action: 'ability';
	readonly target?: Position | string;
	readonly direction?: Direction;
};

export type WaitAction = {
	readonly action: 'wait';
};

export type UnitAction = MoveAction | AttackAction | AbilityAction | WaitAction;

export type MatchType = 'casual' | 'moneymatch' | 'ranked';

export type GameState = {
	readonly matchId: string;
	readonly matchType: MatchType;
	readonly matchSeed: number;
	readonly map: MapState;
	teams: {
		A: { readonly playerId: string; readonly apiKey: string };
		B: { readonly playerId: string; readonly apiKey: string };
	};
	units: Map<string, MutableUnit>;
	unitConfigs: Map<string, UnitLlmConfig>;
	unitMemories: Map<string, UnitMemoryEntry[]>;
	towers: { A: TowerState; B: TowerState };
	round: number;
	activeDefends: Map<string, string>;
	globalRevealActive: { A: boolean; B: boolean };
	cooldowns: Map<string, number>;
	recentEvents: Map<string, string[]>;
	eventLog: Array<import('./protocol.js').EventEnvelope>;
	winner: Team | 'draw' | null;
	enemyActionLog: Map<string, string[]>;
	invalidResponsePatterns: Map<string, string[]>;
	enemyActionTransitions: Map<string, Record<string, number>>;
	deathLessons: Map<Team, string[]>;
	teamChat: Map<Team, string[]>;
	crossGameLessons: Map<Team, string[]>;
	teamObjectives: Map<Team, string>;
	unitSlotMapping: Map<string, string>;
	unitPlans: Map<string, string>;
	teamCommitments: Map<string, string>;
	scratchpads: Map<string, string>;
	strategyProfiles: Map<Team, TeamStrategyProfile>;
};

export function euclideanDistance(a: Position, b: Position): number {
	return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
}

export function manhattanDistance(a: Position, b: Position): number {
	return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

export function tileRange(a: Position, b: Position): number {
	return Math.floor(euclideanDistance(a, b));
}

export function positionKey(pos: Position): string {
	return `${pos[0]},${pos[1]}`;
}

export function parsePositionKey(key: string): Position {
	const [x, y] = key.split(',').map(Number);
	return [x, y];
}

export function isInBounds(pos: Position, width: number, height: number): boolean {
	return pos[0] >= 0 && pos[0] < width && pos[1] >= 0 && pos[1] < height;
}

export function oppositeTeam(team: Team): Team {
	return team === 'A' ? 'B' : 'A';
}
