// Validates unit actions against game rules and state
// Checks ranges, cooldowns, targets, and terrain constraints
import type { GameState, MutableUnit, UnitAction, Position, Direction } from '$lib/types/game.js';
import {
	tileRange,
	isInBounds,
	DEFEND_RANGE,
	euclideanDistance,
	COOLDOWNS,
	oppositeTeam
} from '$lib/types/game.js';
import { hasLineOfSight, getEffectiveMoveSpeed, findPath } from './movementResolver.js';

export type ValidationResult =
	| { readonly valid: true }
	| { readonly valid: false; readonly reason: string };

export function validateAction(
	unit: MutableUnit,
	action: UnitAction,
	state: GameState
): ValidationResult {
	switch (action.action) {
		case 'move': return validateMove(unit, action.target, state);
		case 'attack': return validateAttack(unit, action.target, state);
		case 'ability': return validateAbility(unit, action, state);
		case 'wait': return { valid: true };
		default: return { valid: false, reason: 'Unknown action type' };
	}
}

function validateMove(unit: MutableUnit, target: Position, state: GameState): ValidationResult {
	const tileValidation = validateMoveTile(unit, target, state);
	if (!tileValidation.valid) return tileValidation;

	const maxMoveSpeed = getEffectiveMoveSpeed(unit, state);
	const { path } = findPath(unit.position, target, state, unit, maxMoveSpeed);
	const endpoint = path.length > 0 ? path[path.length - 1] : unit.position;

	if (endpoint[0] !== target[0] || endpoint[1] !== target[1]) {
		return {
			valid: false,
			reason: `Target [${target[0]},${target[1]}] cannot be reached this turn (max move speed:${maxMoveSpeed}); nearest reachable endpoint:[${endpoint[0]},${endpoint[1]}]`
		};
	}

	return { valid: true };
}

function validateMoveTile(unit: MutableUnit, target: Position, state: GameState): ValidationResult {
	if (!isInBounds(target, state.map.width, state.map.height))
		return { valid: false, reason: 'Target tile out of bounds' };

	const tile = state.map.tiles[target[1]][target[0]];
	if (tile.terrain === 'rock') return { valid: false, reason: 'Cannot move to rock tile' };
	if (tile.terrain === 'tree') return { valid: false, reason: 'Cannot move to tree tile' };

	if ((target[0] === state.map.towerA[0] && target[1] === state.map.towerA[1]) ||
		(target[0] === state.map.towerB[0] && target[1] === state.map.towerB[1]))
		return { valid: false, reason: 'Cannot move onto tower tile' };

	for (const other of state.units.values()) {
		if (other.id !== unit.id && other.alive &&
			other.position[0] === target[0] && other.position[1] === target[1])
			return { valid: false, reason: 'Target tile occupied by another unit' };
	}

	return { valid: true };
}

export function getReachableMoveTargets(unit: MutableUnit, state: GameState): Position[] {
	const maxMoveSpeed = getEffectiveMoveSpeed(unit, state);
	const targets: Position[] = [];

	for (let y = 0; y < state.map.height; y++) {
		for (let x = 0; x < state.map.width; x++) {
			if (x === unit.position[0] && y === unit.position[1]) continue;
			const target: Position = [x, y];
			if (!validateMoveTile(unit, target, state).valid) continue;
			const { path } = findPath(unit.position, target, state, unit, maxMoveSpeed);
			const endpoint = path.length > 0 ? path[path.length - 1] : unit.position;
			if (endpoint[0] === target[0] && endpoint[1] === target[1]) targets.push(target);
		}
	}

	return targets;
}

function validateAttack(unit: MutableUnit, targetId: string, state: GameState): ValidationResult {
	if (targetId === 'enemy_tower') {
		const towerPos = oppositeTeam(unit.team) === 'A' ? state.map.towerA : state.map.towerB;
		const range = getEffectiveAttackRange(unit, state);
		const dist = tileRange(unit.position, towerPos);
		if (dist > range) return { valid: false, reason: `Tower out of range (dist:${dist}, range:${range})` };
		if (range > 1 && !hasLineOfSight(unit.position, towerPos, state))
			return { valid: false, reason: 'No line of sight to enemy tower' };
		return { valid: true };
	}

	const target = state.units.get(targetId);
	if (!target) return { valid: false, reason: 'Target unit does not exist' };
	if (!target.alive) return { valid: false, reason: 'Target unit is dead' };
	if (target.team === unit.team) return { valid: false, reason: 'Cannot attack friendly unit' };

	const range = getEffectiveAttackRange(unit, state);
	const dist = tileRange(unit.position, target.position);
	if (dist > range) return { valid: false, reason: `Out of range (dist:${dist}, range:${range})` };
	if (range > 1 && !hasLineOfSight(unit.position, target.position, state))
		return { valid: false, reason: 'No line of sight to target' };

	return { valid: true };
}

function validateAbility(
	unit: MutableUnit,
	action: UnitAction & { action: 'ability' },
	state: GameState
): ValidationResult {
	switch (unit.unitClass) {
		case 'warrior': return validateDefend(unit, action, state);
		case 'lancer': return validatePierce(unit, action, state);
		case 'archer': return validateRain(unit, action, state);
		case 'monk': return validateHeal(unit, action, state);
		case 'scout': return validateReveal(unit, state);
		default: return { valid: false, reason: 'Unknown unit class for ability' };
	}
}

function validateDefend(
	unit: MutableUnit,
	action: UnitAction & { action: 'ability' },
	state: GameState
): ValidationResult {
	if (typeof action.target !== 'string')
		return { valid: false, reason: 'DEFEND requires target ally unit ID' };

	const ally = state.units.get(action.target);
	if (!ally) return { valid: false, reason: 'Target ally does not exist' };
	if (!ally.alive) return { valid: false, reason: 'Target ally is dead' };
	if (ally.team !== unit.team) return { valid: false, reason: 'Can only DEFEND friendly units' };
	if (ally.id === unit.id) return { valid: false, reason: 'Cannot DEFEND yourself' };

	const dist = euclideanDistance(unit.position, ally.position);
	if (dist > DEFEND_RANGE)
		return { valid: false, reason: `Ally out of DEFEND range (dist:${dist.toFixed(1)}, range:${DEFEND_RANGE})` };
	return { valid: true };
}

function validatePierce(
	unit: MutableUnit,
	action: UnitAction & { action: 'ability' },
	state: GameState
): ValidationResult {
	const cd = state.cooldowns.get(unit.id) ?? 0;
	if (cd > 0) return { valid: false, reason: `PIERCE on cooldown (${cd} rounds)` };
	if (!action.direction) return { valid: false, reason: 'PIERCE requires a direction' };

	const valid: Direction[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
	if (!valid.includes(action.direction))
		return { valid: false, reason: `Invalid PIERCE direction: ${action.direction}` };
	return { valid: true };
}

function validateRain(
	unit: MutableUnit,
	action: UnitAction & { action: 'ability' },
	state: GameState
): ValidationResult {
	const cd = state.cooldowns.get(unit.id) ?? 0;
	if (cd > 0) return { valid: false, reason: `RAIN on cooldown (${cd} rounds)` };

	if (!Array.isArray(action.target) || action.target.length !== 2)
		return { valid: false, reason: 'RAIN requires target tile [x, y]' };

	const target = action.target as Position;
	if (!isInBounds(target, state.map.width, state.map.height))
		return { valid: false, reason: 'RAIN target out of bounds' };

	const range = getEffectiveAttackRange(unit, state);
	const dist = tileRange(unit.position, target);
	if (dist > range) return { valid: false, reason: `RAIN out of range (dist:${dist}, range:${range})` };
	return { valid: true };
}

function validateHeal(
	unit: MutableUnit,
	action: UnitAction & { action: 'ability' },
	state: GameState
): ValidationResult {
	const cd = state.cooldowns.get(unit.id) ?? 0;
	if (cd > 0) return { valid: false, reason: `HEAL on cooldown (${cd} rounds)` };
	if (typeof action.target !== 'string') return { valid: false, reason: 'HEAL requires target ally unit ID' };
	if (action.target === unit.id) return { valid: false, reason: 'Cannot self-heal' };

	const ally = state.units.get(action.target);
	if (!ally) return { valid: false, reason: 'Target ally does not exist' };
	if (!ally.alive) return { valid: false, reason: 'Target ally is dead' };
	if (ally.team !== unit.team) return { valid: false, reason: 'Can only HEAL friendly units' };

	const dist = euclideanDistance(unit.position, ally.position);
	if (dist > 2) return { valid: false, reason: `Ally out of HEAL range (dist:${dist.toFixed(1)}, range:2)` };
	return { valid: true };
}

function validateReveal(unit: MutableUnit, state: GameState): ValidationResult {
	const cd = state.cooldowns.get(unit.id) ?? 0;
	if (cd > 0) return { valid: false, reason: `REVEAL on cooldown (${cd} rounds)` };
	return { valid: true };
}

export function getEffectiveAttackRange(unit: MutableUnit, state: GameState): number {
	if (unit.unitClass !== 'archer') return unit.attackRange;
	const tile = state.map.tiles[unit.position[1]][unit.position[0]];
	return tile.terrain === 'elevation' ? unit.attackRange + 1 : unit.attackRange;
}
