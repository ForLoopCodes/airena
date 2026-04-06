// Handles LLM tool calls for distance and threat queries
// Resolves positions from unit IDs, towers, and raw coordinates
import type { GameState, MutableUnit, Position, Direction } from '$lib/types/game.js';
import { euclideanDistance, tileRange, oppositeTeam, BASE_STATS } from '$lib/types/game.js';
import type { UnitAction } from '$lib/types/game.js';
import { getEffectiveMoveSpeed } from '../engine/movementResolver.js';
import { validateAction, getReachableMoveTargets } from '../engine/actionValidator.js';
import { executeAction } from '../engine/actionExecutor.js';

export type ToolDefinition = {
	readonly type: 'function';
	readonly function: {
		readonly name: string;
		readonly description: string;
		readonly parameters: Record<string, unknown>;
	};
};

export type ToolCallRequest = {
	readonly id: string;
	readonly type: 'function';
	readonly function: { readonly name: string; readonly arguments: string };
};

export const TOOL_DEFINITIONS: ToolDefinition[] = [
	{
		type: 'function',
		function: {
			name: 'get_distance',
			description: 'Get the tile distance and euclidean distance between two positions or entities.',
			parameters: {
				type: 'object',
				properties: {
					from: { type: 'string', description: 'Source: unit ID, "enemy_tower", "friendly_tower", "self", or "[x,y]"' },
					to: { type: 'string', description: 'Target: unit ID, "enemy_tower", "friendly_tower", "self", or "[x,y]"' }
				},
				required: ['from', 'to']
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'get_threats_at',
			description: 'Get all enemies that can attack a given tile position. Use to evaluate safety of a move destination.',
			parameters: {
				type: 'object',
				properties: {
					position: { type: 'string', description: 'Tile to check: "[x,y]" coordinates or "self"' }
				},
				required: ['position']
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'get_valid_moves',
			description: 'List all legal tiles this unit can actually reach this turn.',
			parameters: {
				type: 'object',
				properties: {}
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'get_ally_health',
			description: 'Get allied health percentages, cooldowns, and whether each ally is in HEAL range (<=2 tiles).',
			parameters: {
				type: 'object',
				properties: {}
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'get_enemy_pressure',
			description: 'Summarize nearby enemy pressure and expected incoming immediate damage to self.',
			parameters: {
				type: 'object',
				properties: {}
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'simulate_action',
			description: 'Run a lightweight non-mutating simulation of an action JSON and return expected immediate result.',
			parameters: {
				type: 'object',
				properties: {
					actionJson: {
						type: 'object',
						description: 'Action object like {"action":"move","target":[x,y]} or attack/ability/wait variants'
					}
				},
				required: ['actionJson']
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'explain_action_validity',
			description: 'Validate an action JSON and explain why it is valid or invalid.',
			parameters: {
				type: 'object',
				properties: {
					actionJson: {
						type: 'object',
						description: 'Action object like {"action":"attack","target":"enemy_id"}'
					}
				},
				required: ['actionJson']
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'get_team_plan',
			description: 'Return known team commitments for allied units.',
			parameters: {
				type: 'object',
				properties: {}
			}
		}
	}
];

function resolvePosition(ref: string, unit: MutableUnit, state: GameState): Position | null {
	if (ref === 'self') return unit.position;
	if (ref === 'enemy_tower') return oppositeTeam(unit.team) === 'A' ? state.map.towerA : state.map.towerB;
	if (ref === 'friendly_tower') return unit.team === 'A' ? state.map.towerA : state.map.towerB;

	const coordMatch = ref.match(/^\[?\s*(\d+)\s*,\s*(\d+)\s*\]?$/);
	if (coordMatch) return [parseInt(coordMatch[1]), parseInt(coordMatch[2])];

	const target = state.units.get(ref);
	return target?.alive ? target.position : null;
}

function handleGetDistance(args: Record<string, unknown>, unit: MutableUnit, state: GameState): string {
	const fromRef = typeof args.from === 'string' ? args.from : 'self';
	const toRef = typeof args.to === 'string' ? args.to : null;
	if (!toRef) return JSON.stringify({ error: 'missing to position' });

	const fromPos = resolvePosition(fromRef, unit, state);
	const toPos = resolvePosition(toRef, unit, state);
	if (!fromPos || !toPos) return JSON.stringify({ error: 'could not resolve position' });

	return JSON.stringify({
		from: fromRef, to: toRef,
		tile_distance: tileRange(fromPos, toPos),
		euclidean_distance: Math.round(euclideanDistance(fromPos, toPos) * 10) / 10,
		from_position: fromPos, to_position: toPos
	});
}

function handleGetThreats(args: Record<string, unknown>, unit: MutableUnit, state: GameState): string {
	const pos = resolvePosition(typeof args.position === 'string' ? args.position : 'self', unit, state);
	if (!pos) return JSON.stringify({ error: 'could not resolve position' });

	const threats: { id: string; unitClass: string; damage: number; distance: number; canAttack: boolean; canReachNextTurn: boolean }[] = [];

	for (const enemy of state.units.values()) {
		if (enemy.team === unit.team || !enemy.alive) continue;
		const stats = BASE_STATS[enemy.unitClass];
		const dist = euclideanDistance(pos, enemy.position);
		threats.push({
			id: enemy.id,
			unitClass: enemy.unitClass,
			damage: stats.damage,
			distance: Math.round(dist * 10) / 10,
			canAttack: tileRange(pos, enemy.position) <= stats.attackRange,
			canReachNextTurn: dist <= stats.moveSpeed + stats.attackRange
		});
	}

	const attacking = threats.filter(t => t.canAttack);
	const reaching = threats.filter(t => t.canReachNextTurn && !t.canAttack);

	return JSON.stringify({
		position: pos,
		threats_in_range: attacking.length,
		threats_next_turn: reaching.length,
		total_incoming_damage: attacking.reduce((s, t) => s + t.damage, 0),
		details: threats.filter(t => t.canAttack || t.canReachNextTurn)
	});
}

function handleGetValidMoves(unit: MutableUnit, state: GameState): string {
	const moves = getReachableMoveTargets(unit, state);
	return JSON.stringify({
		from: unit.position,
		move_speed: getEffectiveMoveSpeed(unit, state),
		count: moves.length,
		tiles: moves
	});
}

function handleGetAllyHealth(unit: MutableUnit, state: GameState): string {
	const allies = [...state.units.values()]
		.filter((ally) => ally.team === unit.team && ally.alive)
		.map((ally) => {
			const cooldown = state.cooldowns.get(ally.id) ?? 0;
			const hpPct = Math.round((ally.hp / ally.maxHp) * 100);
			const distance = Math.round(euclideanDistance(unit.position, ally.position) * 10) / 10;
			return {
				id: ally.id,
				unitClass: ally.unitClass,
				hp: ally.hp,
				maxHp: ally.maxHp,
				hpPercent: hpPct,
				cooldown,
				distance,
				inHealRange: distance <= 2
			};
		})
		.sort((a, b) => a.hpPercent - b.hpPercent);

	return JSON.stringify({ allies });
}

function handleGetEnemyPressure(unit: MutableUnit, state: GameState): string {
	const enemies = [...state.units.values()].filter((enemy) => enemy.team !== unit.team && enemy.alive);
	const pressureDetails = enemies.map((enemy) => {
		const stats = BASE_STATS[enemy.unitClass];
		const tileDistance = tileRange(unit.position, enemy.position);
		const canAttackNow = tileDistance <= stats.attackRange;
		const canThreatenNextTurn = tileDistance <= stats.attackRange + stats.moveSpeed;
		return {
			id: enemy.id,
			unitClass: enemy.unitClass,
			distance: tileDistance,
			damage: stats.damage,
			canAttackNow,
			canThreatenNextTurn
		};
	});

	const immediateThreats = pressureDetails.filter((item) => item.canAttackNow);
	const nearbyThreats = pressureDetails.filter((item) => item.canThreatenNextTurn);
	const expectedIncomingDamage = immediateThreats.reduce((sum, threat) => sum + threat.damage, 0);
	const pressureLevel = expectedIncomingDamage >= unit.hp
		? 'critical'
		: expectedIncomingDamage >= Math.ceil(unit.maxHp * 0.4)
			? 'high'
			: nearbyThreats.length >= 2
				? 'medium'
				: 'low';

	return JSON.stringify({
		self: unit.id,
		pressureLevel,
		expectedIncomingDamage,
		immediateThreatCount: immediateThreats.length,
		nearbyThreatCount: nearbyThreats.length,
		details: pressureDetails.filter((item) => item.canAttackNow || item.canThreatenNextTurn)
	});
}

function handleSimulateAction(args: Record<string, unknown>, unit: MutableUnit, state: GameState): string {
	const action = parseToolAction(args.actionJson);
	if (!action) return JSON.stringify({ valid: false, reason: 'invalid actionJson format' });

	const validation = validateAction(unit, action, state);
	if (!validation.valid) return JSON.stringify({ valid: false, reason: validation.reason });

	const simulatedState = structuredClone(state) as GameState;
	const simulatedUnit = simulatedState.units.get(unit.id);
	if (!simulatedUnit) return JSON.stringify({ valid: false, reason: 'simulation unit missing' });

	const resolved = executeAction(simulatedUnit, action, simulatedState);
	return JSON.stringify({
		valid: true,
		resolvedKind: resolved.kind,
		immediateResult: summarizeResolvedAction(resolved),
		resolved
	});
}

function handleExplainActionValidity(args: Record<string, unknown>, unit: MutableUnit, state: GameState): string {
	const action = parseToolAction(args.actionJson);
	if (!action) return JSON.stringify({ valid: false, reason: 'invalid actionJson format' });

	const validation = validateAction(unit, action, state);
	return validation.valid
		? JSON.stringify({ valid: true, reason: 'Action is valid.' })
		: JSON.stringify({ valid: false, reason: validation.reason });
}

function handleGetTeamPlan(unit: MutableUnit, state: GameState): string {
	const commitments = [...state.units.values()]
		.filter((ally) => ally.team === unit.team && ally.alive)
		.map((ally) => ({
			id: ally.id,
			commitment: state.teamCommitments.get(ally.id) ?? null
		}))
		.filter((entry) => typeof entry.commitment === 'string' && entry.commitment.trim().length > 0);

	return JSON.stringify({ team: unit.team, commitments });
}

function parseToolAction(actionJson: unknown): UnitAction | null {
	if (typeof actionJson !== 'object' || actionJson === null) return null;
	const obj = actionJson as Record<string, unknown>;
	if (typeof obj.action !== 'string') return null;

	switch (obj.action) {
		case 'move': {
			if (!Array.isArray(obj.target) || obj.target.length !== 2) return null;
			if (!Number.isInteger(obj.target[0]) || !Number.isInteger(obj.target[1])) return null;
			return { action: 'move', target: [obj.target[0], obj.target[1]] };
		}
		case 'attack': {
			if (typeof obj.target !== 'string') return null;
			return { action: 'attack', target: obj.target };
		}
		case 'ability': {
			let target: string | Position | undefined;
			if (typeof obj.target === 'string') {
				target = obj.target;
			} else if (Array.isArray(obj.target) && obj.target.length === 2 && Number.isInteger(obj.target[0]) && Number.isInteger(obj.target[1])) {
				target = [obj.target[0], obj.target[1]];
			}
			const direction = typeof obj.direction === 'string' ? (obj.direction as Direction) : undefined;
			return {
				action: 'ability',
				...(target !== undefined ? { target } : {}),
				...(direction ? { direction } : {})
			};
		}
		case 'wait':
			return { action: 'wait' };
		default:
			return null;
	}
}

function summarizeResolvedAction(action: ReturnType<typeof executeAction>): string {
	switch (action.kind) {
		case 'move':
			return `move to [${action.to[0]},${action.to[1]}] via ${action.path.length} steps`;
		case 'attack':
			return `deal ${action.damage} damage to ${action.targetId}`;
		case 'defend':
			return `defend ${action.targetAllyId}`;
		case 'pierce':
			return action.hitEnemy && action.hitEnemyId
				? `pierce hit ${action.hitEnemyId} for ${action.damage ?? 0}`
				: 'pierce moved without hit';
		case 'rain':
			return `rain affected ${action.hits.length} targets`;
		case 'heal':
			return `heal ${action.targetAllyId} for ${action.healAmount}`;
		case 'reveal':
			return `reveal ${action.revealedEnemies.length} enemies`;
		case 'wait':
			return `wait (${action.reason})`;
	}
}

export function executeToolCall(call: ToolCallRequest, unit: MutableUnit, state: GameState): string {
	try {
		const args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
		switch (call.function.name) {
			case 'get_distance': return handleGetDistance(args, unit, state);
			case 'get_threats_at': return handleGetThreats(args, unit, state);
			case 'get_valid_moves': return handleGetValidMoves(unit, state);
			case 'get_ally_health': return handleGetAllyHealth(unit, state);
			case 'get_enemy_pressure': return handleGetEnemyPressure(unit, state);
			case 'simulate_action': return handleSimulateAction(args, unit, state);
			case 'explain_action_validity': return handleExplainActionValidity(args, unit, state);
			case 'get_team_plan': return handleGetTeamPlan(unit, state);
			default: return JSON.stringify({ error: 'unknown tool' });
		}
	} catch {
		return JSON.stringify({ error: 'invalid arguments' });
	}
}
