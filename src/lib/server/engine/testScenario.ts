import type {
	GameState,
	MutableUnit,
	UnitAction,
	UnitClass,
	Position,
	Direction,
	Team
} from '$lib/types/game.js';
import {
	BASE_STATS,
	TOWER_MAX_HP,
	DEFEND_RANGE,
	euclideanDistance,
	tileRange,
	isInBounds,
	oppositeTeam,
	positionKey
} from '$lib/types/game.js';
import { generateMap, getSpawnPositions } from './mapGenerator.js';
import type { ActionProvider } from './turnResolver.js';

// ── Constants ────────────────────────────────────────────────────

export const TEST_SEED = 42;

const UNIT_CLASSES: UnitClass[] = ['warrior', 'lancer', 'archer', 'monk', 'scout'];
const UNIT_NAMES: Record<UnitClass, string> = {
	warrior: 'Knight',
	lancer: 'Spearhawk',
	archer: 'Longbow',
	monk: 'Sage',
	scout: 'Shadow'
};

// ── Game State Factory ───────────────────────────────────────────

export function createTestGameState(matchId?: string): {
	state: GameState;
	prompts: Map<string, string>;
} {
	const map = generateMap(TEST_SEED);
	const id = matchId ?? `test-${Date.now()}`;

	const units = new Map<string, MutableUnit>();
	const unitConfigs = new Map<string, import('$lib/types/game.js').UnitLlmConfig>();
	const cooldowns = new Map<string, number>();
	const unitMemories = new Map<string, import('$lib/types/game.js').UnitMemoryEntry[]>();

	const occupiedPositions = new Set<string>();
	occupiedPositions.add(positionKey(map.towerA));
	occupiedPositions.add(positionKey(map.towerB));

	const spawnsA = getSpawnPositions(map.towerA, 5, map, new Set(occupiedPositions));
	// Update occupied set with team A spawns
	for (const pos of spawnsA) occupiedPositions.add(positionKey(pos));
	const spawnsB = getSpawnPositions(map.towerB, 5, map, new Set(occupiedPositions));

	for (let i = 0; i < 5; i++) {
		const unitClass = UNIT_CLASSES[i];
		const stats = BASE_STATS[unitClass];
		const name = UNIT_NAMES[unitClass];

		// Team A
		const idA = `a_${unitClass}_${i}`;
		units.set(idA, {
			id: idA,
			name: `${name} A`,
			unitClass,
			team: 'A',
			slotIndex: i,
			hp: stats.hp,
			maxHp: stats.maxHp,
			position: spawnsA[i],
			moveSpeed: stats.moveSpeed,
			damage: stats.damage,
			attackRange: stats.attackRange,
			speed: stats.speed,
			visionRange: stats.visionRange,
			alive: true
		});
		unitConfigs.set(idA, { model: 'test-heuristic', temperature: 0, maxTokens: 0 });
		cooldowns.set(idA, 0);
		unitMemories.set(idA, []);

		// Team B
		const idB = `b_${unitClass}_${i}`;
		units.set(idB, {
			id: idB,
			name: `${name} B`,
			unitClass,
			team: 'B',
			slotIndex: i,
			hp: stats.hp,
			maxHp: stats.maxHp,
			position: spawnsB[i],
			moveSpeed: stats.moveSpeed,
			damage: stats.damage,
			attackRange: stats.attackRange,
			speed: stats.speed,
			visionRange: stats.visionRange,
			alive: true
		});
		unitConfigs.set(idB, { model: 'test-heuristic', temperature: 0, maxTokens: 0 });
		cooldowns.set(idB, 0);
		unitMemories.set(idB, []);
	}

	const state: GameState = {
		matchId: id,
		matchType: 'casual',
		matchSeed: TEST_SEED,
		map,
		teams: {
			A: { playerId: 'test-player-a', apiKey: '' },
			B: { playerId: 'test-player-b', apiKey: '' }
		},
		units,
		unitConfigs,
		unitMemories,
		towers: {
			A: { position: map.towerA, hp: TOWER_MAX_HP },
			B: { position: map.towerB, hp: TOWER_MAX_HP }
		},
		round: 0,
		activeDefends: new Map(),
		globalRevealActive: { A: false, B: false },
		cooldowns,
		recentEvents: new Map(),
		eventLog: [],
		winner: null,
		enemyActionLog: new Map(),
		invalidResponsePatterns: new Map(),
		enemyActionTransitions: new Map(),
		deathLessons: new Map([['A', []], ['B', []]]),
		teamChat: new Map([['A', []], ['B', []]]),
		crossGameLessons: new Map([['A', []], ['B', []]]),
		teamObjectives: new Map([
			['A', 'Destroy enemy tower'],
			['B', 'Destroy enemy tower']
		]),
		unitSlotMapping: new Map(),
		unitPlans: new Map(),
		teamCommitments: new Map(),
		scratchpads: new Map(),
		strategyProfiles: new Map([
			['A', { style: 'balanced', notes: [] }],
			['B', { style: 'balanced', notes: [] }]
		])
	};

	return { state, prompts: new Map() };
}

// ── Action Provider ──────────────────────────────────────────────

export function createTestActionProvider(): ActionProvider {
	// Scripted moments: `${round}:${unitId}` → UnitAction
	const scripts = new Map<string, UnitAction>();

	// Round 1: Both scouts REVEAL
	scripts.set('1:a_scout_4', { action: 'ability' });
	scripts.set('1:b_scout_4', { action: 'ability' });

	// Round 2: Warriors DEFEND their archers
	scripts.set('2:a_warrior_0', { action: 'ability', target: 'a_archer_2' });
	scripts.set('2:b_warrior_0', { action: 'ability', target: 'b_archer_2' });

	// Round 3: Archer A uses RAIN toward enemy cluster, Monk B heals
	// These use the heuristic's targeting since we can't know positions ahead of time
	// but we force the ability to be used by scripting it
	scripts.set('3:a_archer_2', { action: 'ability', target: [16, 16] as Position });
	scripts.set('3:b_monk_3', { action: 'ability', target: 'b_lancer_1' });

	// Round 5: Lancers PIERCE toward enemies
	scripts.set('5:a_lancer_1', { action: 'ability', direction: 'E' as Direction });
	scripts.set('5:b_lancer_1', { action: 'ability', direction: 'W' as Direction });

	// Round 7+: Force tower attacks when possible (validation will reject if out of range)
	scripts.set('7:a_warrior_0', { action: 'attack', target: 'enemy_tower' });
	scripts.set('7:b_warrior_0', { action: 'attack', target: 'enemy_tower' });
	scripts.set('8:a_lancer_1', { action: 'attack', target: 'enemy_tower' });
	scripts.set('8:b_lancer_1', { action: 'attack', target: 'enemy_tower' });
	scripts.set('9:a_warrior_0', { action: 'attack', target: 'enemy_tower' });
	scripts.set('9:b_warrior_0', { action: 'attack', target: 'enemy_tower' });

	return (unitId: string, state: GameState, round: number): UnitAction => {
		// Check scripted actions first
		const key = `${round}:${unitId}`;
		const scripted = scripts.get(key);
		if (scripted) return scripted;

		// Fall back to heuristic
		return heuristicAction(unitId, state);
	};
}

// ── Heuristic Logic ──────────────────────────────────────────────

function heuristicAction(unitId: string, state: GameState): UnitAction {
	const unit = state.units.get(unitId);
	if (!unit) return { action: 'wait' };

	const enemyTeam = oppositeTeam(unit.team);
	const enemies = [...state.units.values()].filter((u) => u.team === enemyTeam && u.alive);
	const allies = [...state.units.values()].filter(
		(u) => u.team === unit.team && u.alive && u.id !== unitId
	);
	const cooldown = state.cooldowns.get(unitId) ?? 0;

	// 1. Try ability if available
	if (cooldown === 0) {
		const ability = tryAbility(unit, state, enemies, allies);
		if (ability) return ability;
	}

	// 2. Attack enemy in range
	if (enemies.length > 0) {
		const nearest = findNearestUnit(unit.position, enemies);
		const dist = tileRange(unit.position, nearest.position);
		if (dist <= unit.attackRange) {
			return { action: 'attack', target: nearest.id };
		}
	}

	// 3. Attack tower in range
	const enemyTower = state.towers[enemyTeam];
	if (enemyTower.hp > 0) {
		const towerDist = tileRange(unit.position, enemyTower.position);
		if (towerDist <= unit.attackRange) {
			return { action: 'attack', target: 'enemy_tower' };
		}
	}

	// 4. Move toward nearest enemy or tower
	const target =
		enemies.length > 0 ? findNearestUnit(unit.position, enemies).position : enemyTower.position;
	const moveTarget = computeMoveTarget(unit, target, state);
	if (moveTarget) {
		return { action: 'move', target: moveTarget };
	}

	return { action: 'wait' };
}

// ── Ability Selection ────────────────────────────────────────────

function tryAbility(
	unit: MutableUnit,
	state: GameState,
	enemies: MutableUnit[],
	allies: MutableUnit[]
): UnitAction | null {
	switch (unit.unitClass) {
		case 'scout': {
			// REVEAL if enemies exist
			if (enemies.length > 0) {
				return { action: 'ability' };
			}
			return null;
		}
		case 'monk': {
			// HEAL the most damaged ally within range 2
			const healable = allies.filter((a) => {
				const dist = euclideanDistance(unit.position, a.position);
				return dist <= 2 && a.hp < a.maxHp;
			});
			if (healable.length > 0) {
				healable.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
				return { action: 'ability', target: healable[0].id };
			}
			return null;
		}
		case 'warrior': {
			// DEFEND nearby ally with lowest HP ratio
			const nearby = allies.filter(
				(a) => euclideanDistance(unit.position, a.position) <= DEFEND_RANGE
			);
			if (nearby.length > 0) {
				nearby.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
				return { action: 'ability', target: nearby[0].id };
			}
			return null;
		}
		case 'lancer': {
			// PIERCE toward nearest enemy if within 4 tiles
			if (enemies.length === 0) return null;
			const nearest = findNearestUnit(unit.position, enemies);
			const dist = euclideanDistance(unit.position, nearest.position);
			if (dist <= 4) {
				const dir = getDirection(unit.position, nearest.position);
				if (dir) return { action: 'ability', direction: dir };
			}
			return null;
		}
		case 'archer': {
			// RAIN toward best enemy cluster
			if (enemies.length === 0) return null;
			const targetPos = findBestRainTarget(unit, enemies);
			if (targetPos) {
				return { action: 'ability', target: targetPos };
			}
			return null;
		}
		default:
			return null;
	}
}

// ── Helpers ──────────────────────────────────────────────────────

function findNearestUnit(pos: Position, units: MutableUnit[]): MutableUnit {
	let nearest = units[0];
	let minDist = euclideanDistance(pos, nearest.position);
	for (const u of units) {
		const d = euclideanDistance(pos, u.position);
		if (d < minDist) {
			minDist = d;
			nearest = u;
		}
	}
	return nearest;
}

function getDirection(from: Position, to: Position): Direction | null {
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	if (dx === 0 && dy === 0) return null;

	const angle = Math.atan2(dy, dx);
	const octant = Math.round(angle / (Math.PI / 4));
	const directions: Direction[] = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
	const idx = ((octant % 8) + 8) % 8;
	return directions[idx];
}

function computeMoveTarget(
	unit: MutableUnit,
	toward: Position,
	state: GameState
): Position | null {
	const dx = toward[0] - unit.position[0];
	const dy = toward[1] - unit.position[1];
	const dist = Math.sqrt(dx * dx + dy * dy);
	if (dist < 1) return null;

	const ndx = dx / dist;
	const ndy = dy / dist;

	// Try positions from moveSpeed down to 1 along the line
	for (let step = unit.moveSpeed; step >= 1; step--) {
		const tx = Math.round(unit.position[0] + ndx * step);
		const ty = Math.round(unit.position[1] + ndy * step);
		const pos: Position = [tx, ty];
		if (isTileWalkable(pos, unit.id, state)) {
			return pos;
		}
	}

	// Fallback: try adjacent tiles that move closer to target
	const dirs: Position[] = [
		[1, 0],
		[0, 1],
		[-1, 0],
		[0, -1],
		[1, 1],
		[-1, 1],
		[1, -1],
		[-1, -1]
	];
	for (const [ddx, ddy] of dirs) {
		const pos: Position = [unit.position[0] + ddx, unit.position[1] + ddy];
		if (
			isTileWalkable(pos, unit.id, state) &&
			euclideanDistance(pos, toward) < euclideanDistance(unit.position, toward)
		) {
			return pos;
		}
	}

	return null;
}

function isTileWalkable(pos: Position, unitId: string, state: GameState): boolean {
	if (!isInBounds(pos, state.map.width, state.map.height)) return false;
	const tile = state.map.tiles[pos[1]][pos[0]];
	if (tile.terrain === 'rock' || tile.terrain === 'tree') return false;
	if (pos[0] === state.map.towerA[0] && pos[1] === state.map.towerA[1]) return false;
	if (pos[0] === state.map.towerB[0] && pos[1] === state.map.towerB[1]) return false;
	for (const u of state.units.values()) {
		if (u.alive && u.id !== unitId && u.position[0] === pos[0] && u.position[1] === pos[1]) {
			return false;
		}
	}
	return true;
}

function findBestRainTarget(unit: MutableUnit, enemies: MutableUnit[]): Position | null {
	let bestPos: Position | null = null;
	let bestCount = 0;

	for (const enemy of enemies) {
		const pos = enemy.position;
		if (tileRange(unit.position, pos) > unit.attackRange) continue;

		let count = 0;
		for (const other of enemies) {
			if (euclideanDistance(pos, other.position) <= 2) {
				count++;
			}
		}
		if (count > bestCount) {
			bestCount = count;
			bestPos = pos;
		}
	}

	// Fallback: single enemy in range
	if (!bestPos) {
		for (const enemy of enemies) {
			if (tileRange(unit.position, enemy.position) <= unit.attackRange) {
				return enemy.position;
			}
		}
	}

	return bestPos;
}
