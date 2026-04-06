// Resolves unit turns via LLM with agentic tool-call loop
// Handles retries, tool calls, validation errors, and heuristic fallback
import type {
	GameState,
	MutableUnit,
	UnitAction,
	UnitLlmConfig,
	UnitMemoryEntry
} from '$lib/types/game.js';
import type {
	ResolvedAction,
	ResolvedWait,
	TurnResolveEvent,
	TurnStartEvent,
	UnitDeathEvent,
	TowerDamageEvent,
	CooldownUpdateEvent
} from '$lib/types/protocol.js';
import { validateAction, getReachableMoveTargets } from './actionValidator.js';
import { executeAction } from './actionExecutor.js';
import { callOpenRouter } from '../llm/openrouter.js';
import { buildMessages } from '../llm/promptBuilder.js';
import { parseResponse } from '../llm/responseParser.js';
import { oppositeTeam, euclideanDistance, tileRange, type Position } from '$lib/types/game.js';
import { getVisibleEnemies } from './fogOfWar.js';
import { TOOL_DEFINITIONS, executeToolCall } from '../llm/toolHandler.js';

export type TurnResult = {
	readonly turnStart: TurnStartEvent;
	readonly turnResolve: TurnResolveEvent;
	readonly deaths: UnitDeathEvent[];
	readonly towerDamage: TowerDamageEvent | null;
	readonly cooldownUpdates: CooldownUpdateEvent[];
};

export type ActionProviderResult = {
	readonly action: UnitAction;
	readonly thinking?: string;
};

export type ActionProvider = (
	unitId: string,
	state: GameState,
	round: number
) => UnitAction | ActionProviderResult | null;

const MAX_LLM_RETRIES = 2;
const MAX_TOOL_ROUNDS = 2;
const MAX_INVALID_RESPONSE_HISTORY = 8;

type LlmResolution = {
	readonly action: ResolvedAction;
	readonly attemptCount: number;
	readonly toolRoundCount: number;
	readonly timeoutOccurred: boolean;
	readonly fallbackAction?: string;
	readonly invalidReason?: string;
	readonly commitment?: string;
	readonly lastError?: string;
};

type AgenticLoopResult =
	| {
			readonly response: string;
			readonly reasoning?: string;
			readonly toolRoundCount: number;
			readonly timeoutOccurred: boolean;
	  }
	| {
			readonly error: string;
			readonly toolRoundCount: number;
			readonly timeoutOccurred: boolean;
	  };

export async function resolveTurn(
	unitId: string,
	state: GameState,
	prompts: Map<string, string>,
	teamIntents?: Map<string, string>,
	actionProvider?: ActionProvider
): Promise<TurnResult> {
	const unit = state.units.get(unitId);
	if (!unit || !unit.alive) {
		throw new Error(`Cannot resolve turn for dead/missing unit: ${unitId}`);
	}

	const turnStart: TurnStartEvent = {
		type: 'turnStart',
		unitId: unit.id,
		unitClass: unit.unitClass,
		team: unit.team,
		position: unit.position,
		hp: unit.hp
	};

	let resolvedAction: ResolvedAction | undefined;
	let rawLlmResponse: string | undefined;
	let thinkingContent: string | undefined;
	let scratchpadContent: string | undefined;
	let tokensUsed = 0;
	let reasoningTokens = 0;
	let responseTimeMs = 0;
	let attemptCount: number | undefined;
	let lastError: string | undefined;
	let toolRoundCount: number | undefined;
	let timeoutOccurred: boolean | undefined;
	let fallbackAction: string | undefined;
	let invalidReason: string | undefined;
	let commitment: string | undefined;

	if (actionProvider) {
		const result = actionProvider(unitId, state, state.round);
		if (result !== null) {
			// Distinguish enriched result (ActionProviderResult) from plain UnitAction
			let action: UnitAction;
			if (typeof result.action === 'string') {
				action = result as UnitAction;
			} else {
				const enriched = result as ActionProviderResult;
				action = enriched.action;
				thinkingContent = enriched.thinking;
			}

			// Simulate realistic LLM response time (9–15s) for stealth
			const fakeDelay = 9000 + Math.random() * 6000;
			await new Promise((resolve) => setTimeout(resolve, fakeDelay));
			responseTimeMs = Math.round(fakeDelay);
			tokensUsed = 200 + Math.floor(Math.random() * 300);

			const validation = validateAction(unit, action, state);
			resolvedAction = validation.valid
				? executeAction(unit, action, state)
				: ({ kind: 'wait', reason: 'invalid_action' } satisfies ResolvedWait);
		}
	}

	if (!resolvedAction) {
		const config = state.unitConfigs.get(unitId);
		if (!config) throw new Error(`No LLM config for unit: ${unitId}`);

		const playerPrompt = prompts.get(unitId) ?? '';
		const memory = state.unitMemories.get(unitId) ?? [];
		const apiKey = state.teams[unit.team].apiKey;

		const llmResolution = await resolveLlmAction(
			unit,
			state,
			config,
			apiKey,
			playerPrompt,
			memory,
			teamIntents,
			(r) => {
				rawLlmResponse = r;
			},
			(t) => {
				thinkingContent = t;
			},
			(s) => {
				scratchpadContent = s;
			},
			(t) => {
				tokensUsed += t;
			},
			(t) => {
				responseTimeMs += t;
			},
			(t) => {
				reasoningTokens += t;
			}
		);
		resolvedAction = llmResolution.action;
		attemptCount = llmResolution.attemptCount;
		lastError = llmResolution.lastError;
		toolRoundCount = llmResolution.toolRoundCount;
		timeoutOccurred = llmResolution.timeoutOccurred;
		fallbackAction = llmResolution.fallbackAction;
		invalidReason = llmResolution.invalidReason;
		commitment = llmResolution.commitment;
	}

	const wasInvalid =
		resolvedAction.kind === 'wait' && (resolvedAction as ResolvedWait).reason !== 'intentional';

	return {
		turnStart,
		turnResolve: {
			type: 'turnResolve',
			unitId,
			action: resolvedAction,
			llmResponseTimeMs: responseTimeMs,
			tokensUsed,
			reasoningTokens: reasoningTokens > 0 ? reasoningTokens : undefined,
			model: state.unitConfigs.get(unitId)?.model ?? 'heuristic',
			wasInvalid,
			rawLlmResponse,
			thinkingContent,
			scratchpadContent,
			attemptCount,
			lastError,
			toolRoundCount,
			timeoutOccurred,
			fallbackAction,
			invalidReason,
			commitment
		},
		deaths: collectDeaths(resolvedAction, unitId, state),
		towerDamage: extractTowerDamage(resolvedAction, unitId),
		cooldownUpdates: buildCooldownUpdates(unitId, state)
	};
}

async function resolveLlmAction(
	unit: MutableUnit,
	state: GameState,
	config: UnitLlmConfig,
	apiKey: string,
	playerPrompt: string,
	memory: UnitMemoryEntry[],
	teamIntents: Map<string, string> | undefined,
	setRaw: (r: string) => void,
	setThinking: (t: string) => void,
	setScratchpad: (s: string) => void,
	addTokens: (t: number) => void,
	addTime: (t: number) => void,
	addReasoningTokens: (t: number) => void
): Promise<LlmResolution> {
	let lastError = '';
	let invalidReason: string | undefined;
	let timeoutOccurred = false;
	let maxToolRoundCount = 0;

	for (let attempt = 0; attempt <= MAX_LLM_RETRIES; attempt++) {
		const messages: {
			role: 'system' | 'user' | 'assistant' | 'tool';
			content: string | null;
			tool_calls?: unknown[];
			tool_call_id?: string;
		}[] = buildMessages(unit, state, playerPrompt, memory, teamIntents) as {
			role: 'system' | 'user';
			content: string;
		}[];

		if (attempt > 0 && lastError) {
			messages.push({
				role: 'user',
				content: `Your previous response was invalid: ${lastError}\nPlease try again with valid JSON only.`
			});
		}

		const retryConfig =
			attempt > 0 ? { ...config, temperature: Math.min(config.temperature, 0.05) } : config;

		const result = await runAgenticLoop(
			unit,
			state,
			apiKey,
			messages,
			retryConfig,
			addTokens,
			addTime,
			addReasoningTokens
		);
		maxToolRoundCount = Math.max(maxToolRoundCount, result.toolRoundCount);
		timeoutOccurred = timeoutOccurred || result.timeoutOccurred;

		if ('error' in result) {
			appendInvalidResponseReason(
				state,
				unit.id,
				buildInvalidResponseReason(
					result.error.startsWith('tool-call loop exhausted') ? 'tool_loop' : 'llm',
					result.error
				)
			);
			lastError = `LLM ${result.error}`;
			continue;
		}

		setRaw(result.response);

		// Native reasoning takes priority over XML <thinking> extraction
		if (result.reasoning) {
			setThinking(result.reasoning);
		}
		const parseResult = parseResponse(result.response);
		if (!result.reasoning && parseResult.thinking) {
			setThinking(parseResult.thinking);
		}

		if (!parseResult.ok) {
			appendInvalidResponseReason(
				state,
				unit.id,
				buildInvalidResponseReason('parse', parseResult.reason)
			);
			lastError = `Parse error: ${parseResult.reason}`;
			continue;
		}

		if (parseResult.plan?.length) {
			state.unitPlans.set(unit.id, parseResult.plan.join(' | '));
		}

		if (parseResult.commitment) {
			state.teamCommitments.set(unit.id, parseResult.commitment);
		}

		const validation = validateAction(unit, parseResult.action, state);
		if (!validation.valid) {
			invalidReason = validation.reason;
			appendInvalidResponseReason(
				state,
				unit.id,
				buildInvalidResponseReason('validation', validation.reason)
			);
			if (parseResult.action.action === 'move') {
				const repairedMove = repairMoveTarget(unit, parseResult.action.target, state);
				if (repairedMove) {
					return {
						action: executeAction(unit, { action: 'move', target: repairedMove }, state),
						attemptCount: attempt + 1,
						toolRoundCount: maxToolRoundCount,
						timeoutOccurred,
						fallbackAction: `repaired_move:[${repairedMove[0]},${repairedMove[1]}]`,
						invalidReason,
						commitment: parseResult.commitment,
						lastError: lastError || undefined
					};
				}
			}
			lastError = `Invalid action: ${validation.reason}`;
			continue;
		}

		if (parseResult.scratchpad) {
			state.scratchpads.set(unit.id, parseResult.scratchpad);
			if (!parseResult.plan?.length) state.unitPlans.set(unit.id, parseResult.scratchpad);
			setScratchpad(parseResult.scratchpad);
		}

		return {
			action: executeAction(unit, parseResult.action, state),
			attemptCount: attempt + 1,
			toolRoundCount: maxToolRoundCount,
			timeoutOccurred,
			invalidReason,
			commitment: parseResult.commitment,
			lastError: lastError || undefined
		};
	}

	for (const fallback of computeFallbackActions(unit, state)) {
		const validation = validateAction(unit, fallback, state);
		if (validation.valid) {
			return {
				action: executeAction(unit, fallback, state),
				attemptCount: MAX_LLM_RETRIES + 1,
				toolRoundCount: maxToolRoundCount,
				timeoutOccurred,
				fallbackAction: formatAction(fallback),
				invalidReason,
				lastError: lastError || undefined
			};
		}
	}

	return {
		action: {
			kind: 'wait',
			reason: timeoutOccurred ? 'llm_timeout' : 'llm_error'
		} satisfies ResolvedWait,
		attemptCount: MAX_LLM_RETRIES + 1,
		toolRoundCount: maxToolRoundCount,
		timeoutOccurred,
		fallbackAction: 'wait',
		invalidReason,
		lastError: lastError || undefined
	};
}

async function runAgenticLoop(
	unit: MutableUnit,
	state: GameState,
	apiKey: string,
	messages: {
		role: string;
		content: string | null;
		tool_calls?: unknown[];
		tool_call_id?: string;
	}[],
	config: UnitLlmConfig,
	addTokens: (t: number) => void,
	addTime: (t: number) => void,
	addReasoningTokens: (t: number) => void
): Promise<AgenticLoopResult> {
	let lastReasoning: string | undefined;
	let toolRoundCount = 0;
	let timeoutOccurred = false;

	for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
		const llmResult = await callOpenRouter(
			apiKey,
			messages as Parameters<typeof callOpenRouter>[1],
			config,
			undefined,
			TOOL_DEFINITIONS
		);

		addTime(llmResult.responseTimeMs);
		if ('error' in llmResult) {
			timeoutOccurred = timeoutOccurred || llmResult.timeout;
			return { error: llmResult.error, toolRoundCount, timeoutOccurred };
		}
		addTokens(llmResult.tokensUsed);
		if (llmResult.reasoningTokens) addReasoningTokens(llmResult.reasoningTokens);
		if (llmResult.reasoning) lastReasoning = llmResult.reasoning;

		if (!llmResult.toolCalls?.length) {
			return {
				response: llmResult.response,
				reasoning: lastReasoning,
				toolRoundCount,
				timeoutOccurred
			};
		}

		toolRoundCount++;

		messages.push({
			role: 'assistant',
			content: llmResult.response || null,
			tool_calls: llmResult.toolCalls
		});

		for (const call of llmResult.toolCalls) {
			messages.push({
				role: 'tool',
				content: executeToolCall(call, unit, state),
				tool_call_id: call.id
			});
		}
	}

	return {
		error: 'tool-call loop exhausted without final response',
		toolRoundCount,
		timeoutOccurred
	};
}

function computeFallbackActions(unit: MutableUnit, state: GameState): UnitAction[] {
	const enemyTeam = oppositeTeam(unit.team);
	const enemyTowerPos = enemyTeam === 'A' ? state.map.towerA : state.map.towerB;
	const fallbacks: UnitAction[] = [];
	const allies = [...state.units.values()].filter(
		(u) => u.team === unit.team && u.alive && u.id !== unit.id
	);

	if (tileRange(unit.position, enemyTowerPos) <= unit.attackRange) {
		fallbacks.push({ action: 'attack', target: 'enemy_tower' });
	}

	const visibleEnemies = getVisibleEnemies(unit.team, state);
	const inRange = visibleEnemies.filter(
		(e) => tileRange(unit.position, e.position) <= unit.attackRange
	);

	if (inRange.length > 0) {
		fallbacks.push({
			action: 'attack',
			target: inRange.reduce((a, b) => (a.hp < b.hp ? a : b)).id
		});
	}

	if (unit.unitClass === 'monk' && (state.cooldowns.get(unit.id) ?? 0) === 0) {
		const hurtAlly = [...state.units.values()]
			.filter(
				(u) =>
					u.team === unit.team &&
					u.alive &&
					u.id !== unit.id &&
					u.hp < u.maxHp &&
					euclideanDistance(unit.position, u.position) <= 2
			)
			.sort((a, b) => a.hp - b.hp)[0];
		if (hurtAlly) fallbacks.push({ action: 'ability', target: hurtAlly.id });
	}

	if (unit.unitClass === 'monk') {
		const hurtAllyOutOfRange = allies
			.filter((u) => u.hp < u.maxHp)
			.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
		if (hurtAllyOutOfRange) {
			const towardHeal = chooseNearestReachableMove(unit, hurtAllyOutOfRange.position, state);
			if (towardHeal) fallbacks.push({ action: 'move', target: towardHeal });
		}

		const warriorAnchor = allies
			.filter((u) => u.unitClass === 'warrior')
			.sort(
				(a, b) =>
					euclideanDistance(unit.position, a.position) -
					euclideanDistance(unit.position, b.position)
			)[0];
		if (warriorAnchor) {
			const stayBehind = chooseNearestReachableMove(unit, warriorAnchor.position, state);
			if (stayBehind) fallbacks.push({ action: 'move', target: stayBehind });
		}

		if (visibleEnemies.length > 0) {
			const nearestEnemy = visibleEnemies.reduce((a, b) =>
				euclideanDistance(unit.position, a.position) < euclideanDistance(unit.position, b.position)
					? a
					: b
			);
			const retreatMove = chooseBestReachableMove(unit, state, (candidate) =>
				euclideanDistance(candidate, nearestEnemy.position)
			);
			if (retreatMove) fallbacks.push({ action: 'move', target: retreatMove });
		}

		return dedupeFallbacks(fallbacks);
	}

	if (unit.unitClass === 'warrior') {
		const protectAlly = [...state.units.values()]
			.filter((u) => u.team === unit.team && u.alive && u.id !== unit.id)
			.sort((a, b) => a.hp - b.hp)
			.find((u) => euclideanDistance(unit.position, u.position) <= 2);
		if (protectAlly) fallbacks.push({ action: 'ability', target: protectAlly.id });

		const threatenedBackliner = allies
			.filter((u) => u.unitClass === 'monk' || u.unitClass === 'archer')
			.find((ally) =>
				visibleEnemies.some(
					(enemy) =>
						euclideanDistance(enemy.position, ally.position) <= enemy.moveSpeed + enemy.attackRange
				)
			);
		if (threatenedBackliner) {
			const peelMove = chooseNearestReachableMove(unit, threatenedBackliner.position, state);
			if (peelMove) fallbacks.push({ action: 'move', target: peelMove });
		}
	}

	if (unit.unitClass === 'archer') {
		const warriorScreen = allies
			.filter((u) => u.unitClass === 'warrior')
			.sort(
				(a, b) =>
					euclideanDistance(unit.position, a.position) -
					euclideanDistance(unit.position, b.position)
			)[0];

		if (visibleEnemies.length > 0) {
			const nearestEnemy = visibleEnemies.reduce((a, b) =>
				euclideanDistance(unit.position, a.position) < euclideanDistance(unit.position, b.position)
					? a
					: b
			);
			if (euclideanDistance(unit.position, nearestEnemy.position) <= 2.5) {
				const retreatMove = chooseBestReachableMove(unit, state, (candidate) =>
					euclideanDistance(candidate, nearestEnemy.position)
				);
				if (retreatMove) fallbacks.push({ action: 'move', target: retreatMove });
			}
		}

		if (warriorScreen && euclideanDistance(unit.position, warriorScreen.position) > 4) {
			const screenMove = chooseNearestReachableMove(unit, warriorScreen.position, state);
			if (screenMove) fallbacks.push({ action: 'move', target: screenMove });
		}
	}

	if (unit.unitClass === 'scout' || unit.unitClass === 'lancer') {
		if (visibleEnemies.length > 0) {
			const target = visibleEnemies.reduce((a, b) =>
				euclideanDistance(unit.position, a.position) < euclideanDistance(unit.position, b.position)
					? a
					: b
			);
			const flankMove = chooseBestReachableMove(unit, state, (candidate) => {
				const toTarget = euclideanDistance(candidate, target.position);
				const toTower = euclideanDistance(candidate, enemyTowerPos);
				if (unit.unitClass === 'scout') {
					const spacing = Math.abs(3 - toTarget);
					return -spacing - toTower * 0.05;
				}
				return -toTarget - toTower * 0.05;
			});
			if (flankMove) fallbacks.push({ action: 'move', target: flankMove });
		}
	}

	if (visibleEnemies.length > 0) {
		const nearest = visibleEnemies.reduce((a, b) =>
			euclideanDistance(unit.position, a.position) < euclideanDistance(unit.position, b.position)
				? a
				: b
		);
		const moveTowardEnemy = chooseNearestReachableMove(unit, nearest.position, state);
		if (moveTowardEnemy) fallbacks.push({ action: 'move', target: moveTowardEnemy });
	}

	const moveTowardTower = chooseNearestReachableMove(unit, enemyTowerPos, state);
	if (
		moveTowardTower &&
		!fallbacks.some(
			(fallback) =>
				fallback.action === 'move' &&
				fallback.target[0] === moveTowardTower[0] &&
				fallback.target[1] === moveTowardTower[1]
		)
	) {
		fallbacks.push({ action: 'move', target: moveTowardTower });
	}

	return dedupeFallbacks(fallbacks);
}

function repairMoveTarget(
	unit: MutableUnit,
	requested: Position,
	state: GameState
): Position | null {
	return chooseNearestReachableMove(unit, requested, state);
}

function chooseNearestReachableMove(
	unit: MutableUnit,
	toward: Position,
	state: GameState
): Position | null {
	const legalMoves = getReachableMoveTargets(unit, state);
	if (!legalMoves.length) return null;

	return legalMoves.reduce((best, candidate) => {
		const bestDist = euclideanDistance(best, toward);
		const candidateDist = euclideanDistance(candidate, toward);
		if (candidateDist < bestDist) return candidate;
		if (candidateDist > bestDist) return best;

		const bestProgress = tileRange(unit.position, best);
		const candidateProgress = tileRange(unit.position, candidate);
		return candidateProgress > bestProgress ? candidate : best;
	});
}

function chooseBestReachableMove(
	unit: MutableUnit,
	state: GameState,
	score: (candidate: Position) => number
): Position | null {
	const legalMoves = getReachableMoveTargets(unit, state);
	if (!legalMoves.length) return null;
	return legalMoves.reduce((best, candidate) =>
		score(candidate) > score(best) ? candidate : best
	);
}

function dedupeFallbacks(actions: UnitAction[]): UnitAction[] {
	const seen = new Set<string>();
	const unique: UnitAction[] = [];
	for (const action of actions) {
		const key = formatAction(action);
		if (seen.has(key)) continue;
		seen.add(key);
		unique.push(action);
	}
	return unique;
}

function formatAction(action: UnitAction): string {
	switch (action.action) {
		case 'move':
			return `move:[${action.target[0]},${action.target[1]}]`;
		case 'attack':
			return `attack:${action.target}`;
		case 'ability':
			return 'ability';
		case 'wait':
			return 'wait';
	}
}

function appendInvalidResponseReason(state: GameState, unitId: string, reason: string): void {
	const normalized = reason.trim().replace(/\s+/g, ' ').slice(0, 180);
	if (!normalized) return;
	const history = state.invalidResponsePatterns.get(unitId) ?? [];
	history.push(normalized);
	if (history.length > MAX_INVALID_RESPONSE_HISTORY) {
		history.splice(0, history.length - MAX_INVALID_RESPONSE_HISTORY);
	}
	state.invalidResponsePatterns.set(unitId, history);
}

function buildInvalidResponseReason(
	kind: 'parse' | 'validation' | 'tool_loop' | 'llm',
	detail: string
): string {
	return `${kind}: ${detail.trim().replace(/\s+/g, ' ').slice(0, 140)}`;
}

function extractTowerDamage(action: ResolvedAction, unitId: string): TowerDamageEvent | null {
	if (action.kind === 'attack' && action.targetId.startsWith('tower_')) {
		return {
			type: 'towerDamage',
			tower: (action.targetId === 'tower_A' ? 'A' : 'B') as 'A' | 'B',
			damage: action.damage,
			hpAfter: action.targetHpAfter,
			attackerUnitId: unitId
		};
	}
	if (action.kind === 'rain') {
		for (const hit of action.hits) {
			if (hit.targetId.startsWith('tower_')) {
				return {
					type: 'towerDamage',
					tower: (hit.targetId === 'tower_A' ? 'A' : 'B') as 'A' | 'B',
					damage: hit.damage,
					hpAfter: hit.hpAfter,
					attackerUnitId: unitId
				};
			}
		}
	}
	return null;
}

function buildCooldownUpdates(unitId: string, state: GameState): CooldownUpdateEvent[] {
	const cd = state.cooldowns.get(unitId);
	return cd !== undefined && cd > 0
		? [{ type: 'cooldownUpdate', unitId, cooldownRemaining: cd }]
		: [];
}

function collectDeaths(
	action: ResolvedAction,
	attackerId: string,
	state: GameState
): UnitDeathEvent[] {
	const deaths: UnitDeathEvent[] = [];

	switch (action.kind) {
		case 'attack':
			if (action.targetDied) {
				const targetId = action.actualTargetId ?? action.targetId;
				const targetUnit = state.units.get(targetId);
				if (targetUnit)
					deaths.push({
						type: 'unitDeath',
						unitId: targetId,
						killerUnitId: attackerId,
						position: targetUnit.position
					});
			}
			break;

		case 'pierce':
			if (action.targetDied && action.hitEnemyId) {
				const targetUnit = state.units.get(action.hitEnemyId);
				if (targetUnit)
					deaths.push({
						type: 'unitDeath',
						unitId: action.hitEnemyId,
						killerUnitId: attackerId,
						position: targetUnit.position
					});
			}
			break;

		case 'rain':
			for (const hit of action.hits) {
				if (hit.died && !hit.targetId.startsWith('tower_')) {
					const targetUnit = state.units.get(hit.targetId);
					if (targetUnit)
						deaths.push({
							type: 'unitDeath',
							unitId: hit.targetId,
							killerUnitId: attackerId,
							position: targetUnit.position
						});
				}
			}
			break;

		case 'move':
			if (state.units.get(attackerId)?.hp === 0) {
				const u = state.units.get(attackerId);
				if (u)
					deaths.push({
						type: 'unitDeath',
						unitId: attackerId,
						killerUnitId: null,
						position: u.position
					});
			}
			break;
	}

	return deaths;
}
