// Deterministic AI engine — all-lancer kite strategy
// Uses complete game state (no fog of war) to make perfect decisions
import type {
	GameState,
	MutableUnit,
	UnitAction,
	Team,
	Position,
	Direction
} from '$lib/types/game.js';
import {
	DIRECTIONS,
	PIERCE_DAMAGE,
	ELEVATION_DAMAGE_REDUCTION,
	tileRange,
	euclideanDistance,
	oppositeTeam,
	isInBounds
} from '$lib/types/game.js';
import { validateAction, getReachableMoveTargets, getEffectiveAttackRange } from './actionValidator.js';
import type { ActionProvider, ActionProviderResult } from './turnResolver.js';

// Class priority for focus fire (higher = kill first)
const CLASS_PRIORITY: Record<string, number> = {
	monk: 100,
	archer: 80,
	scout: 40,
	lancer: 60,
	warrior: 20
};

export function createDeterministicAI(aiTeam: Team): ActionProvider {
	let lastRound = -1;
	let focusTargetId: string | null = null;
	let towerRushActive = false;

	return (unitId: string, state: GameState, round: number): ActionProviderResult | null => {
		const unit = state.units.get(unitId);
		if (!unit || unit.team !== aiTeam) return null;

		// Recompute round context on new round
		if (round !== lastRound) {
			lastRound = round;
			focusTargetId = pickFocusTarget(state, aiTeam);
			towerRushActive = shouldRushTower(state, aiTeam, round);
		}

		// Focus target may have died mid-round — recheck
		if (focusTargetId) {
			const ft = state.units.get(focusTargetId);
			if (!ft || !ft.alive) {
				focusTargetId = pickFocusTarget(state, aiTeam);
			}
		}

		const { action, reasoning } = lancerDecisionWithReasoning(unit, state, focusTargetId, towerRushActive);

		// Validate before returning — fall back to safe move or wait
		const validation = validateAction(unit, action, state);
		if (validation.valid) return { action, thinking: reasoning };

		// Fallback: try moving toward enemy tower
		const fallback = safeMoveToward(unit, getEnemyTowerPos(state, aiTeam), state);
		if (fallback) {
			const fv = validateAction(unit, fallback, state);
			if (fv.valid) return { action: fallback, thinking: `${reasoning} Primary invalid, falling back to advance toward enemy tower.` };
		}

		return { action: { action: 'wait' }, thinking: `${reasoning} All options invalid, forced to wait.` };
	};
}

// ── Focus Target Selection ─────────────────────────────────────

function pickFocusTarget(state: GameState, aiTeam: Team): string | null {
	const enemies = getEnemies(state, aiTeam);
	if (enemies.length === 0) return null;

	const allies = getAllies(state, aiTeam);
	let bestId: string | null = null;
	let bestScore = -Infinity;

	for (const enemy of enemies) {
		let score = CLASS_PRIORITY[enemy.unitClass] ?? 0;

		// Killability: low HP = easier to finish
		score += (1 - enemy.hp / enemy.maxHp) * 50;

		// Reachability: how close is the nearest ally?
		let minDist = Infinity;
		for (const ally of allies) {
			const d = tileRange(ally.position, enemy.position);
			if (d < minDist) minDist = d;
		}
		// Closer enemies are better targets (penalty for far away)
		score -= minDist * 3;

		// Bonus if we can definitely kill this round (HP <= 25 * number of allies that can reach)
		const alliesInStrikeRange = allies.filter(
			(a) => tileRange(a.position, enemy.position) <= a.moveSpeed + 1
		).length;
		if (enemy.hp <= alliesInStrikeRange * 25) score += 80;

		if (score > bestScore) {
			bestScore = score;
			bestId = enemy.id;
		}
	}

	return bestId;
}

// ── Tower Rush Check ───────────────────────────────────────────

function shouldRushTower(state: GameState, aiTeam: Team, round: number): boolean {
	const enemies = getEnemies(state, aiTeam);
	if (enemies.length <= 2) return true;
	if (round >= 7) return true;

	const enemyTower = state.towers[oppositeTeam(aiTeam)];
	if (enemyTower.hp <= 50) return true;

	return false;
}

// ── Lancer Decision Tree (with reasoning) ─────────────────────

function lancerDecisionWithReasoning(
	unit: MutableUnit,
	state: GameState,
	focusTargetId: string | null,
	towerRush: boolean
): { action: UnitAction; reasoning: string } {
	const lines: string[] = [];
	const enemyTeam = oppositeTeam(unit.team);
	const enemyTowerPos = state.towers[enemyTeam].position;
	const enemyTowerHp = state.towers[enemyTeam].hp;
	const distToTower = tileRange(unit.position, enemyTowerPos);

	if (towerRush) lines.push('Tower rush is active.');
	if (focusTargetId) {
		const ft = state.units.get(focusTargetId);
		if (ft) lines.push(`Focus target: ${focusTargetId} (${ft.unitClass}, ${ft.hp}HP).`);
	}

	// 1. Attack tower if in range AND (rushing or can finish it)
	if (distToTower <= 1 && (towerRush || enemyTowerHp <= unit.damage)) {
		lines.push(`Adjacent to enemy tower (${enemyTowerHp}HP). Attacking tower.`);
		return { action: { action: 'attack', target: 'enemy_tower' }, reasoning: lines.join(' ') };
	}

	// 2. Attack focus target if adjacent
	if (focusTargetId) {
		const ft = state.units.get(focusTargetId);
		if (ft && ft.alive && tileRange(unit.position, ft.position) <= 1) {
			lines.push(`Focus target ${focusTargetId} is adjacent. Attacking.`);
			return { action: { action: 'attack', target: focusTargetId }, reasoning: lines.join(' ') };
		}
	}

	// 3. PIERCE if off cooldown and can hit a valuable target
	const cooldown = state.cooldowns.get(unit.id) ?? 0;
	if (cooldown === 0) {
		const pierce = pickBestPierceDirection(unit, state, focusTargetId);
		if (pierce) {
			lines.push(`Pierce off cooldown. Best direction: ${pierce}.`);
			return { action: { action: 'ability', direction: pierce }, reasoning: lines.join(' ') };
		}
		lines.push('Pierce available but no valuable targets in line.');
	} else {
		lines.push(`Pierce on cooldown (${cooldown} rounds).`);
	}

	// 4. Attack any adjacent enemy (opportunistic)
	const adjacentEnemy = findBestAdjacentEnemy(unit, state);
	if (adjacentEnemy) {
		lines.push(`Adjacent enemy ${adjacentEnemy} found. Attacking opportunistically.`);
		return { action: { action: 'attack', target: adjacentEnemy }, reasoning: lines.join(' ') };
	}

	// 5. If tower rushing, move toward tower
	if (towerRush) {
		const move = safeMoveToward(unit, enemyTowerPos, state);
		if (move) {
			lines.push('Rushing tower. Moving toward enemy tower.');
			return { action: move, reasoning: lines.join(' ') };
		}
	}

	// 6. Move toward focus target
	if (focusTargetId) {
		const ft = state.units.get(focusTargetId);
		if (ft && ft.alive) {
			const move = safeMoveToward(unit, ft.position, state);
			if (move) {
				lines.push(`Moving toward focus target ${focusTargetId}.`);
				return { action: move, reasoning: lines.join(' ') };
			}
		}
	}

	// 7. Move toward enemy tower
	const move = safeMoveToward(unit, enemyTowerPos, state);
	if (move) {
		lines.push('No immediate targets. Advancing toward enemy tower.');
		return { action: move, reasoning: lines.join(' ') };
	}

	lines.push('No valid moves available. Waiting.');
	return { action: { action: 'wait' }, reasoning: lines.join(' ') };
}

// ── PIERCE Direction Scoring ───────────────────────────────────

function pickBestPierceDirection(
	unit: MutableUnit,
	state: GameState,
	focusTargetId: string | null
): Direction | null {
	let bestDir: Direction | null = null;
	let bestScore = 0;

	for (const dir of Object.keys(DIRECTIONS) as Direction[]) {
		const [dx, dy] = DIRECTIONS[dir];
		let hitEnemyId: string | null = null;
		let hitPos: Position | null = null;

		// Simulate pierce path (up to 3 tiles)
		for (let i = 1; i <= 3; i++) {
			const nx = unit.position[0] + dx * i;
			const ny = unit.position[1] + dy * i;
			const pos: Position = [nx, ny];

			if (!isInBounds(pos, state.map.width, state.map.height)) break;
			const tile = state.map.tiles[ny][nx];
			if (tile.terrain === 'rock') break;
			if (
				(nx === state.map.towerA[0] && ny === state.map.towerA[1]) ||
				(nx === state.map.towerB[0] && ny === state.map.towerB[1])
			)
				break;

			// Check for enemy at this position
			for (const u of state.units.values()) {
				if (u.alive && u.team !== unit.team && u.position[0] === nx && u.position[1] === ny) {
					hitEnemyId = u.id;
					hitPos = pos;
					break;
				}
			}
			if (hitEnemyId) break;
		}

		if (!hitEnemyId || !hitPos) continue;

		const enemy = state.units.get(hitEnemyId)!;
		let score = 10; // base score for hitting something

		// Bonus for hitting focus target
		if (hitEnemyId === focusTargetId) score += 30;

		// Bonus for squishy targets
		score += CLASS_PRIORITY[enemy.unitClass] ?? 0;

		// Big bonus if this kills the target
		const pierceDmg = applyTerrainMod(PIERCE_DAMAGE, hitPos, state);
		if (enemy.hp <= pierceDmg) score += 50;

		// Penalty if target has active DEFEND (damage redirects to warrior)
		if (state.activeDefends.has(hitEnemyId)) score -= 40;

		if (score > bestScore) {
			bestScore = score;
			bestDir = dir;
		}
	}

	// Only pierce if score is meaningful
	return bestScore >= 20 ? bestDir : null;
}

// ── Movement ───────────────────────────────────────────────────

function safeMoveToward(
	unit: MutableUnit,
	target: Position,
	state: GameState
): UnitAction | null {
	const reachable = getReachableMoveTargets(unit, state);
	if (reachable.length === 0) return null;

	const enemies = getEnemies(state, unit.team as Team);
	const rainThreat = hasRainThreat(state, unit.team as Team);

	let bestTile: Position | null = null;
	let bestScore = -Infinity;

	for (const tile of reachable) {
		const distToTarget = euclideanDistance(tile, target);
		// Primary: get closer to target
		let score = -distToTarget * 10;

		// Secondary: stay away from enemy archers if they can shoot us
		for (const enemy of enemies) {
			if (enemy.unitClass === 'archer') {
				const range = getEffectiveAttackRange(enemy, state);
				const distToArcher = tileRange(tile, enemy.position);
				if (distToArcher <= range) {
					score -= 80; // heavily penalize being in archer range
				}
			}
			// Avoid being adjacent to melee enemies (unless it's our target)
			if (enemy.attackRange <= 1) {
				const distToMelee = tileRange(tile, enemy.position);
				if (distToMelee <= 1) score -= 30;
			}
		}

		// Anti-RAIN spread: penalize tiles near other allies if RAIN is a threat
		if (rainThreat) {
			const allies = getAllies(state, unit.team as Team);
			for (const ally of allies) {
				if (ally.id === unit.id) continue;
				if (euclideanDistance(tile, ally.position) <= 2) {
					score -= 25;
				}
			}
		}

		if (score > bestScore) {
			bestScore = score;
			bestTile = tile;
		}
	}

	if (!bestTile) return null;
	return { action: 'move', target: bestTile };
}

// ── Helpers ────────────────────────────────────────────────────

function getEnemies(state: GameState, aiTeam: Team): MutableUnit[] {
	const enemyTeam = oppositeTeam(aiTeam);
	return [...state.units.values()].filter((u) => u.team === enemyTeam && u.alive);
}

function getAllies(state: GameState, aiTeam: Team): MutableUnit[] {
	return [...state.units.values()].filter((u) => u.team === aiTeam && u.alive);
}

function getEnemyTowerPos(state: GameState, aiTeam: Team): Position {
	return state.towers[oppositeTeam(aiTeam)].position;
}

function findBestAdjacentEnemy(unit: MutableUnit, state: GameState): string | null {
	const enemyTeam = oppositeTeam(unit.team);
	let bestId: string | null = null;
	let lowestHp = Infinity;

	for (const u of state.units.values()) {
		if (u.team !== enemyTeam || !u.alive) continue;
		if (tileRange(unit.position, u.position) <= 1 && u.hp < lowestHp) {
			lowestHp = u.hp;
			bestId = u.id;
		}
	}

	return bestId;
}

function hasRainThreat(state: GameState, aiTeam: Team): boolean {
	const enemyTeam = oppositeTeam(aiTeam);
	for (const u of state.units.values()) {
		if (u.team !== enemyTeam || !u.alive || u.unitClass !== 'archer') continue;
		const cd = state.cooldowns.get(u.id) ?? 0;
		if (cd === 0) return true;
	}
	return false;
}

function applyTerrainMod(baseDamage: number, targetPos: Position, state: GameState): number {
	const tile = state.map.tiles[targetPos[1]][targetPos[0]];
	if (tile.terrain === 'elevation') {
		return Math.floor(baseDamage * ELEVATION_DAMAGE_REDUCTION);
	}
	return baseDamage;
}
