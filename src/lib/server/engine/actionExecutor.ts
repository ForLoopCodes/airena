// Executes validated unit actions and mutates game state
// Handles movement, attacks, and all five class abilities
import type { GameState, MutableUnit, UnitAction, Position, Direction } from '$lib/types/game.js';
import type {
	ResolvedAction,
	ResolvedMove,
	ResolvedAttack,
	ResolvedDefend,
	ResolvedPierce,
	ResolvedRain,
	ResolvedHeal,
	ResolvedReveal,
	ResolvedWait,
	RainHit,
	RevealedEnemy
} from '$lib/types/protocol.js';
import {
	DIRECTIONS,
	PIERCE_DAMAGE,
	RAIN_DAMAGE,
	HEAL_AMOUNT,
	COOLDOWNS,
	isInBounds,
	oppositeTeam,
	euclideanDistance
} from '$lib/types/game.js';
import { calculateDamage, applyTerrainModifier, dealTowerDamage } from './damageCalculator.js';
import { findPath, getEffectiveMoveSpeed } from './movementResolver.js';

export function executeAction(unit: MutableUnit, action: UnitAction, state: GameState): ResolvedAction {
	switch (action.action) {
		case 'move': return executeMove(unit, action.target, state);
		case 'attack': return executeAttack(unit, action.target, state);
		case 'ability': return executeAbility(unit, action, state);
		case 'wait': return { kind: 'wait', reason: 'intentional' } satisfies ResolvedWait;
	}
}

function executeMove(unit: MutableUnit, target: Position, state: GameState): ResolvedMove {
	const { path, terrainEffects } = findPath(unit.position, target, state, unit, getEffectiveMoveSpeed(unit, state));
	const from = unit.position;
	const to = path.length > 0 ? path[path.length - 1] : from;

	for (const effect of terrainEffects) {
		if (effect.effect === 'drop_damage' && effect.damage) {
			unit.hp = Math.max(0, unit.hp - effect.damage);
			if (unit.hp === 0) unit.alive = false;
		}
	}

	if (path.length > 0) unit.position = to;
	return { kind: 'move', path, from, to, terrainEffects };
}

function executeAttack(unit: MutableUnit, targetId: string, state: GameState): ResolvedAttack {
	if (targetId === 'enemy_tower') {
		const enemyTeam = oppositeTeam(unit.team);
		const { finalDamage, hpAfter } = dealTowerDamage(enemyTeam, unit.damage, state);
		return {
			kind: 'attack',
			targetId: `tower_${enemyTeam}`,
			damage: finalDamage,
			targetHpAfter: hpAfter,
			targetDied: hpAfter === 0,
			wasDefendRedirected: false
		};
	}

	const result = calculateDamage(unit.damage, targetId, state);
	return {
		kind: 'attack',
		targetId,
		damage: result.finalDamage,
		targetHpAfter: result.targetHpAfter,
		targetDied: result.targetDied,
		wasDefendRedirected: result.wasDefendRedirected,
		actualTargetId: result.wasDefendRedirected ? result.actualTargetId : undefined
	};
}

function executeAbility(unit: MutableUnit, action: UnitAction & { action: 'ability' }, state: GameState): ResolvedAction {
	switch (unit.unitClass) {
		case 'warrior': return executeDefend(unit, action.target as string, state);
		case 'lancer': return executePierce(unit, action.direction as Direction, state);
		case 'archer': return executeRain(unit, action.target as Position, state);
		case 'monk': return executeHeal(unit, action.target as string, state);
		case 'scout': return executeReveal(unit, state);
		default: return { kind: 'wait', reason: 'invalid_action' } satisfies ResolvedWait;
	}
}

function executeDefend(unit: MutableUnit, targetAllyId: string, state: GameState): ResolvedDefend {
	state.activeDefends.set(targetAllyId, unit.id);
	return { kind: 'defend', targetAllyId };
}

function executePierce(unit: MutableUnit, direction: Direction, state: GameState): ResolvedPierce {
	const [dx, dy] = DIRECTIONS[direction];
	const from = unit.position;
	const path: Position[] = [];
	let hitEnemy = false;
	let hitEnemyId: string | undefined;
	let damage: number | undefined;
	let targetHpAfter: number | undefined;
	let targetDied: boolean | undefined;
	let landingPos = from;

	for (let i = 1; i <= 3; i++) {
		const nx = from[0] + dx * i;
		const ny = from[1] + dy * i;
		const nextPos: Position = [nx, ny];

		if (!isInBounds(nextPos, state.map.width, state.map.height)) break;
		if (state.map.tiles[ny][nx].terrain === 'rock') break;
		if ((nextPos[0] === state.map.towerA[0] && nextPos[1] === state.map.towerA[1]) ||
			(nextPos[0] === state.map.towerB[0] && nextPos[1] === state.map.towerB[1])) break;

		path.push(nextPos);

		const enemyAtPos = findUnitAt(nextPos, state);
		if (enemyAtPos && enemyAtPos.team !== unit.team) {
			hitEnemy = true;
			hitEnemyId = enemyAtPos.id;
			const pierceDmg = applyTerrainModifier(PIERCE_DAMAGE, enemyAtPos.position, state);
			enemyAtPos.hp = Math.max(0, enemyAtPos.hp - pierceDmg);
			damage = pierceDmg;
			targetHpAfter = enemyAtPos.hp;
			targetDied = enemyAtPos.hp === 0;
			if (targetDied) enemyAtPos.alive = false;

			const behindPos: Position = [nx + dx, ny + dy];
			if (isInBounds(behindPos, state.map.width, state.map.height) &&
				state.map.tiles[ny + dy][nx + dx].terrain !== 'rock' &&
				!findUnitAt(behindPos, state) &&
				!(behindPos[0] === state.map.towerA[0] && behindPos[1] === state.map.towerA[1]) &&
				!(behindPos[0] === state.map.towerB[0] && behindPos[1] === state.map.towerB[1])) {
				landingPos = behindPos;
				path.push(behindPos);
			} else {
				landingPos = i > 1 ? (path[path.length - 2] ?? from) : from;
			}
			break;
		}
		landingPos = nextPos;
	}

	unit.position = landingPos;
	state.cooldowns.set(unit.id, COOLDOWNS.pierce);
	return { kind: 'pierce', direction, from, to: landingPos, path, hitEnemy, hitEnemyId, damage, targetHpAfter, targetDied };
}

function executeRain(unit: MutableUnit, targetTile: Position, state: GameState): ResolvedRain {
	const hits: RainHit[] = [];

	for (const target of state.units.values()) {
		if (!target.alive) continue;
		if (euclideanDistance(targetTile, target.position) > 2) continue;
		const rainDmg = applyTerrainModifier(RAIN_DAMAGE, target.position, state);
		target.hp = Math.max(0, target.hp - rainDmg);
		if (target.hp === 0) target.alive = false;
		hits.push({ targetId: target.id, damage: rainDmg, hpAfter: target.hp, died: target.hp === 0, isFriendlyFire: target.team === unit.team });
	}

	for (const [team, tower] of [['A', state.towers.A] as const, ['B', state.towers.B] as const]) {
		if (euclideanDistance(targetTile, tower.position) <= 2 && tower.hp > 0) {
			tower.hp = Math.max(0, tower.hp - RAIN_DAMAGE);
			hits.push({ targetId: `tower_${team}`, damage: RAIN_DAMAGE, hpAfter: tower.hp, died: tower.hp === 0, isFriendlyFire: team === unit.team });
		}
	}

	state.cooldowns.set(unit.id, COOLDOWNS.rain);
	return { kind: 'rain', targetTile, hits };
}

function executeHeal(unit: MutableUnit, targetAllyId: string, state: GameState): ResolvedHeal {
	const ally = state.units.get(targetAllyId)!;
	const healAmount = Math.min(HEAL_AMOUNT, ally.maxHp - ally.hp);
	ally.hp = Math.min(ally.maxHp, ally.hp + healAmount);
	state.cooldowns.set(unit.id, COOLDOWNS.heal);
	return { kind: 'heal', targetAllyId, healAmount, targetHpAfter: ally.hp };
}

function executeReveal(unit: MutableUnit, state: GameState): ResolvedReveal {
	state.globalRevealActive[unit.team] = true;
	const revealedEnemies: RevealedEnemy[] = [...state.units.values()]
		.filter((u) => u.team !== unit.team && u.alive)
		.map((e) => ({ id: e.id, position: e.position, hp: e.hp, unitClass: e.unitClass }));
	state.cooldowns.set(unit.id, COOLDOWNS.reveal);
	return { kind: 'reveal', revealedEnemies };
}

function findUnitAt(pos: Position, state: GameState): MutableUnit | undefined {
	for (const unit of state.units.values()) {
		if (unit.alive && unit.position[0] === pos[0] && unit.position[1] === pos[1]) return unit;
	}
	return undefined;
}
