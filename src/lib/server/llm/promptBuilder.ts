// Builds LLM prompts with strategic guidance and team context
// Provides spatial hints, threat analysis, and valid action enumeration
import type { GameState, MutableUnit, UnitMemoryEntry, Position } from '$lib/types/game.js';
import {
	BASE_STATS,
	COOLDOWNS,
	oppositeTeam,
	euclideanDistance,
	tileRange,
	type UnitClass
} from '$lib/types/game.js';
import { buildUnitVisibleState, getVisibleEnemies } from '../engine/fogOfWar.js';
import { computeTurnOrder } from '../engine/turnOrder.js';
import { buildStrategicBriefing } from '../engine/strategicAdvisor.js';
import { buildActionRiskTable } from '../engine/riskAssessor.js';
import { modelImmediateConsequences } from '../engine/consequenceModeler.js';
import { buildStyleDirective, classifyPromptStyle } from '../engine/performanceClassifier.js';
import { buildFailurePatterns } from '../memory/patternMatcher.js';
import { buildMemoryQueryContext, retrieveRelevantMemories } from '../memory/memoryRetrieval.js';

const ABILITY_DESCRIPTIONS: Record<UnitClass, string> = {
	warrior: `DEFEND(ally) - {"action":"ability","target":"ally_unit_id"}
  Redirect all damage from ally to you until next turn. Range: 2 tiles. No cooldown.`,
	lancer: `PIERCE(dir) - {"action":"ability","direction":"N|NE|E|SE|S|SW|W|NW"}
  Dash 3 tiles in a line. Hit enemy = 30 dmg + land behind. CD: 3 rounds.`,
	archer: `RAIN(tile) - {"action":"ability","target":[x,y]}
  10 dmg AoE, 2-tile radius. Hits ALL units. No LOS needed. CD: 3 rounds.
  Passive: HIGH GROUND - +1 range on elevation.`,
	monk: `HEAL(ally) - {"action":"ability","target":"ally_unit_id"}
  Restore 25 HP to ally within 2 tiles. No self-heal. CD: 2 rounds.`,
	scout: `REVEAL - {"action":"ability"}
  Show ALL enemy positions to team this round. CD: 3 rounds.
  Passive: BUSH RUNNER - +1 move on bush tile.`
};

const DEFAULT_STRATEGIES: Record<UnitClass, string> = {
	warrior: `You are the frontline tank. Move toward threats and DEFEND injured allies.
Attack when in range. Position between enemies and your softer allies.`,
	lancer: `You are a fast assassin. Flank enemy archers and monks. Use PIERCE to burst squishies.
Avoid engaging warriors head-on unless they're low HP.`,
	archer: `You are ranged DPS. Stay behind your warrior, attack from max range.
Use RAIN on clusters of enemies. Seek elevation for +1 range.`,
	monk: `You are the healer. Stay near allies (within 2 tiles). HEAL the most injured ally.
Avoid frontline combat. Your damage is low — prioritize keeping allies alive.`,
	scout: `You are reconnaissance. Use REVEAL when team is blind (enemies hidden).
Move through bushes for +1 speed. Find and track enemy positions for your team.`
};

export function buildSystemMessage(unit: MutableUnit): string {
	const stats = BASE_STATS[unit.unitClass];
	return `You are a unit in EVAL.BET ARENA, a tactical combat game.
Your team's objective is to destroy the enemy tower.

ACTIONS:
- MOVE: {"action":"move","target":[x,y]} — Move up to ${stats.moveSpeed} tiles toward target.
- ATTACK: {"action":"attack","target":"unit_id"} — Attack enemy/tower in range ${stats.attackRange}.
- ABILITY: {"action":"ability",...params} — Class-specific ability.
- WAIT: {"action":"wait"} — Do nothing.

RULES:
- NO OVERLAPPING: You cannot move to a tile occupied by any other unit (ally or enemy). Choose a different adjacent tile.
- Movement uses pathfinding — you specify a destination, not individual steps.

TOOLS:
You have access to tools. Call them to gather information before deciding.
- get_distance(from, to) — measure exact distances. from/to: unit IDs, "enemy_tower", "friendly_tower", "self", or "[x,y]".
- get_threats_at(position) — check how many enemies can attack a tile. position: "[x,y]" or "self".
Use these to verify range and evaluate move safety.

RESPONSE FORMAT:
Return JSON ONLY. No markdown, no code fences, no XML tags, no prose.
Your response MUST be a single JSON object with this shape:
{"plan":["...","...","..."],"commitment":"...","mostDangerousEnemy":"...","leastDangerousEnemy":"...","action":"move|attack|ability|wait",...}
For move use target:[x,y]. For attack use target:"unit_id|enemy_tower". For ability include needed target/direction fields.

YOUR CLASS: ${unit.unitClass}
HP:${stats.hp} Move:${stats.moveSpeed} Dmg:${stats.damage} Range:${stats.attackRange} Speed:${stats.speed} Vision:${stats.visionRange}

TERRAIN: grass(normal) rock/tree(impassable) bush(hide from >2 tiles) elevation(+10% defense, climb via stairs) stairs(climb access)
Dropping off elevation = 5 dmg. Target "enemy_tower" to attack tower.

ABILITY: ${ABILITY_DESCRIPTIONS[unit.unitClass]}

TURN ORDER: Teams alternate turns (A1, B1, A2, B2, ...). Within each team, higher Speed acts first. If you act before an enemy, strike first.
WORKING MEMORY: Your <scratchpad> persists between turns. Use it to track multi-turn plans, threats, and goals. Keep it concise.`;
}

export function buildUserPrompt(
	unit: MutableUnit,
	state: GameState,
	playerPrompt: string,
	memory: UnitMemoryEntry[],
	teamIntents?: Map<string, string>
): string {
	const visState = buildUnitVisibleState(unit, state);
	const cooldown = state.cooldowns.get(unit.id) ?? 0;
	const enemyTeam = oppositeTeam(unit.team);
	const enemyTower = enemyTeam === 'A' ? state.towers.A : state.towers.B;
	const friendlyTower = unit.team === 'A' ? state.towers.A : state.towers.B;
	const turnOrder = computeTurnOrder(state);

	const tile = state.map.tiles[unit.position[1]]?.[unit.position[0]];
	const terrain = tile?.terrain ?? 'grass';
	let effectiveRange = unit.attackRange;
	let effectiveSpeed = unit.moveSpeed;
	const passives: string[] = [];

	if (unit.unitClass === 'archer' && terrain === 'elevation') {
		passives.push('HIGH_GROUND: range ' + (unit.attackRange + 1));
		effectiveRange = unit.attackRange + 1;
	}
	if (unit.unitClass === 'scout' && terrain === 'bush') {
		passives.push('BUSH_RUNNER: move ' + (unit.moveSpeed + 1));
		effectiveSpeed = unit.moveSpeed + 1;
	}

	const stateStr = formatCompactState(
		unit, state, visState, terrain, effectiveRange, effectiveSpeed,
		passives, cooldown, enemyTower, friendlyTower, turnOrder
	);

	const strategy = playerPrompt.trim() || DEFAULT_STRATEGIES[unit.unitClass];
	const teamObjective = state.teamObjectives.get(unit.team)?.trim();
	const strategyProfile = state.strategyProfiles.get(unit.team);
	const styleDirective = buildStyleDirective(classifyPromptStyle(unit, state));

	let prompt = `COMMANDER'S ORDERS:\n${strategy}\n`;
	prompt += `\n${styleDirective}\n`;
	if (teamObjective) {
		prompt += `\nTEAM OBJECTIVE:\n${teamObjective}\n`;
	}

	if (strategyProfile) {
		prompt += `\nTEAM STRATEGY PROFILE:\nStyle: ${strategyProfile.style}`;
		if (strategyProfile.notes.length) {
			prompt += `\nNotes:\n${strategyProfile.notes.slice(-5).map((note) => `- ${note}`).join('\n')}`;
		}
		prompt += '\n';
	}

	const scratchpad = state.scratchpads.get(unit.id);
	if (scratchpad) {
		prompt += `\nYOUR WORKING MEMORY (from your last turn):\n${scratchpad}\n`;
	}

	const plan = state.unitPlans.get(unit.id);
	if (plan) {
		const latestEvent = state.recentEvents.get(unit.id)?.slice(-1)[0];
		prompt += `\nYOUR PREVIOUS PLAN:\n${plan}\n`;
		if (latestEvent) prompt += `PLAN STATUS: Latest event -> ${latestEvent}\n`;
	}

	const priorCommitment = state.teamCommitments.get(unit.id)?.trim();
	if (priorCommitment) {
		prompt += `\nYOUR PREVIOUS COMMITMENT:\n${priorCommitment}\n`;
	}

	const allyCommitments = [...state.teamCommitments.entries()]
		.filter(([id, commitment]) => id !== unit.id && commitment.trim().length > 0)
		.map(([id, commitment]) => ({ id, commitment: commitment.trim(), ally: state.units.get(id) }))
		.filter(({ ally }) => ally?.alive && ally.team === unit.team)
		.map(({ id, commitment }) => `- ${id}: ${commitment}`);
	if (allyCommitments.length) {
		prompt += `\nTEAM COMMITMENTS:\n${allyCommitments.join('\n')}\n`;
	}

	const relevantMemory = retrieveRelevantMemories(
		memory,
		buildMemoryQueryContext(unit.id, state),
		buildPreferredMemoryTags(unit, state),
		5
	);
	if (relevantMemory.length > 0) {
		prompt += `\nPAST EXPERIENCE:\n${relevantMemory.map((m) => `[${m.event}] ${m.content}`).join('\n')}\n`;
	}

	const unitRecentEvents = state.recentEvents.get(unit.id);
	if (unitRecentEvents?.length) {
		prompt += `\nRECENT EVENTS:\n${unitRecentEvents.slice(-15).map((e) => `- ${e}`).join('\n')}\n`;
	}

	prompt += `\n${stateStr}`;

	prompt += buildSpatialGuidance(unit, enemyTower.position, state);
	prompt += buildThreatAnalysis(unit, visState, state);
	prompt += buildPriorityStack(unit, visState, state, effectiveRange);
	prompt += buildInvalidResponseFeedback(unit, state);
	prompt += buildCooldownTimeline(unit, state);
	prompt += buildActionRiskSection(unit, state);
	prompt += buildConsequenceSection(unit, state);
	prompt += buildFriendlyFireWarning(unit, visState, state);
	prompt += buildValidActions(unit, visState, state, cooldown, effectiveRange);
	prompt += buildAllyStatus(unit, state);
	prompt += buildTurnOrderAnalysis(unit, turnOrder, state);
	prompt += buildTeamIntents(unit, teamIntents);
	prompt += buildFailurePatternSection(unit, state);
	prompt += buildStrategicBriefing(unit, state);

	return prompt;
}

export function buildMessages(
	unit: MutableUnit,
	state: GameState,
	playerPrompt: string,
	memory: UnitMemoryEntry[],
	teamIntents?: Map<string, string>
): { role: 'system' | 'user'; content: string }[] {
	return [
		{ role: 'system', content: buildSystemMessage(unit) },
		{ role: 'user', content: buildUserPrompt(unit, state, playerPrompt, memory, teamIntents) }
	];
}

function formatCompactState(
	unit: MutableUnit,
	state: GameState,
	visState: ReturnType<typeof buildUnitVisibleState>,
	terrain: string,
	effectiveRange: number,
	effectiveSpeed: number,
	passives: string[],
	cooldown: number,
	enemyTower: { position: Position; hp: number },
	friendlyTower: { position: Position; hp: number },
	turnOrder: string[]
): string {
	let s = `GAME STATE (R${state.round}/10):\n`;
	s += `You: ${unit.id}(${unit.unitClass}) [${unit.position}] ${unit.hp}/${unit.maxHp}HP`;
	s += ` move:${effectiveSpeed} range:${effectiveRange} CD:${cooldown}`;
	if (terrain !== 'grass') s += ` terrain:${terrain}`;
	if (passives.length) s += ` [${passives.join(', ')}]`;
	s += ` status:[${getUnitStatuses(unit, state).join(',')}]\n`;
	s += `Friend tower: [${friendlyTower.position}] ${friendlyTower.hp}HP\n`;
	s += `Enemy tower: [${enemyTower.position}] ${enemyTower.hp}HP\n`;

	if (visState.visibleAllies.length > 0) {
		s += `Allies: ${visState.visibleAllies.map((a) => `${a.id}(${a.unitClass})[${a.position}]${a.hp}HP`).join(', ')}\n`;
	}
	if (visState.visibleEnemies.length > 0) {
		s += `Enemies: ${visState.visibleEnemies.map((e) => `${e.id}(${e.unitClass})[${e.position}]${e.hp}HP`).join(', ')}\n`;
	}
	if (visState.visibleTerrain.length > 0) {
		s += `Terrain: ${visState.visibleTerrain.map((t) => `${t.type}[${t.pos}]`).join(', ')}\n`;
	}
	if (visState.globalRevealActive) s += `GLOBAL REVEAL ACTIVE\n`;
	s += `Turn order: ${turnOrder.join(' → ')}`;
	return s;
}

function buildSpatialGuidance(unit: MutableUnit, enemyTowerPos: Position, state: GameState): string {
	const dist = Math.round(euclideanDistance(unit.position, enemyTowerPos));
	const dx = enemyTowerPos[0] - unit.position[0];
	const dy = enemyTowerPos[1] - unit.position[1];

	let dir = '';
	if (Math.abs(dy) > Math.abs(dx) * 2) dir = dy < 0 ? 'NORTH' : 'SOUTH';
	else if (Math.abs(dx) > Math.abs(dy) * 2) dir = dx > 0 ? 'EAST' : 'WEST';
	else dir = (dy < 0 ? 'NORTH' : 'SOUTH') + (dx > 0 ? 'EAST' : 'WEST');

	const turnsToReach = Math.ceil(dist / unit.moveSpeed);
	let s = `\n\nOBJECTIVE: Enemy tower is ${dist} tiles ${dir} (~${turnsToReach} turns to reach).`;

	if (tileRange(unit.position, enemyTowerPos) <= unit.attackRange) {
		s += ` *** IN ATTACK RANGE — ATTACK NOW! ***`;
	}

	const midX = Math.round((unit.position[0] + enemyTowerPos[0]) / 2);
	const midY = Math.round((unit.position[1] + enemyTowerPos[1]) / 2);
	s += ` Waypoint: [${midX},${midY}]`;

	return s;
}

function buildThreatAnalysis(
	unit: MutableUnit,
	visState: ReturnType<typeof buildUnitVisibleState>,
	state: GameState
): string {
	if (visState.visibleEnemies.length === 0) {
		return '\n\nTHREAT: None visible — advance toward objective.';
	}

	const threats: string[] = [];
	let totalIncoming = 0;
	let immediate = 0;

	for (const enemy of visState.visibleEnemies) {
		const enemyUnit = state.units.get(enemy.id)!;
		const stats = BASE_STATS[enemyUnit.unitClass];
		const dist = euclideanDistance(unit.position, enemy.position);
		const canReach = dist <= stats.moveSpeed + stats.attackRange;
		const inRangeNow = dist <= stats.attackRange;
		const hitsToKillYou = Math.ceil(unit.hp / stats.damage);
		const hitsToKillThem = Math.ceil(enemyUnit.hp / unit.damage);

		let t = `- ${enemy.id}(${enemy.unitClass},${enemy.hp}HP): `;
		if (inRangeNow) {
			t += `⚠️ IN RANGE! ${stats.damage}dmg. `;
			totalIncoming += stats.damage;
			immediate++;
		} else if (canReach) {
			t += `Can reach next turn. `;
		} else {
			t += `${Math.round(dist)} tiles away. `;
		}
		t += `Kills you in ${hitsToKillYou}hits, you kill in ${hitsToKillThem}hits.`;

		const cd = state.cooldowns.get(enemy.id) ?? 0;
		if (enemyUnit.unitClass === 'lancer' && cd === 0 && dist <= 8) t += ' ⚠️PIERCE ready!';
		if (enemyUnit.unitClass === 'archer' && cd === 0 && dist <= 6) t += ' ⚠️RAIN ready!';
		threats.push(t);
	}

	let header = immediate >= 2
		? `THREAT: CRITICAL — ${immediate} enemies in range, ~${totalIncoming}dmg incoming`
		: immediate === 1
			? 'THREAT: Moderate — 1 enemy in range'
			: 'THREAT: Low — enemies visible but out of range';

	if (totalIncoming >= unit.hp) header += '. *** LETHAL — RETREAT OR GET HEALED ***';

	return `\n\n${header}\n${threats.join('\n')}`;
}

function buildPriorityStack(
	unit: MutableUnit,
	visState: ReturnType<typeof buildUnitVisibleState>,
	state: GameState,
	effectiveRange: number
): string {
	const allies = [...state.units.values()].filter((u) => u.team === unit.team && u.alive);
	const enemies = visState.visibleEnemies;
	const threatenedMonk = allies
		.filter((ally) => ally.unitClass === 'monk')
		.find((ally) =>
			enemies.some((enemy) => {
				const enemyStats = BASE_STATS[enemy.unitClass];
				return (
					euclideanDistance(enemy.position, ally.position) <=
					enemyStats.attackRange + enemyStats.moveSpeed
				);
			})
		);

	const backlinePriority = enemies
		.filter((enemy) => enemy.unitClass === 'archer' || enemy.unitClass === 'monk' || enemy.unitClass === 'lancer')
		.sort((a, b) => {
			const aScore = BASE_STATS[a.unitClass].damage * 2 + (a.hp <= unit.damage ? 18 : 0) - euclideanDistance(unit.position, a.position);
			const bScore = BASE_STATS[b.unitClass].damage * 2 + (b.hp <= unit.damage ? 18 : 0) - euclideanDistance(unit.position, b.position);
			return bScore - aScore;
		})[0];

	const enemyTower = state.towers[oppositeTeam(unit.team)];
	const inTowerRange = tileRange(unit.position, enemyTower.position) <= effectiveRange;
	const immediateThreats = enemies.filter(
		(enemy) => tileRange(enemy.position, unit.position) <= BASE_STATS[enemy.unitClass].attackRange
	).length;
	const safeToPush = inTowerRange || immediateThreats <= 1 || unit.hp / unit.maxHp > 0.6;

	const preserveLine = threatenedMonk
		? `1) Preserve healer ${threatenedMonk.id} immediately (threatened this turn window).`
		: allies.some((ally) => ally.unitClass === 'monk')
			? '1) Preserve monk/healer positioning and keep heal lanes open.'
			: '1) Preserve your own unit and avoid isolated lethal trades.';

	const backlineLine = backlinePriority
		? `2) Eliminate high-threat backline first: ${backlinePriority.id} (${backlinePriority.unitClass}).`
		: '2) Pressure backline priorities (archer/monk/lancer) when they become visible.';

	const towerLine = inTowerRange
		? '3) Push tower now: enemy_tower is in range.'
		: safeToPush
			? '3) Push tower path this turn because risk is manageable.'
			: '3) Delay tower push briefly; reduce nearby threats, then advance.';

	return `\n\nPRIORITY STACK:\n${preserveLine}\n${backlineLine}\n${towerLine}`;
}

function buildInvalidResponseFeedback(unit: MutableUnit, state: GameState): string {
	const recentInvalidReasons = state.invalidResponsePatterns.get(unit.id)?.slice(-4);
	if (!recentInvalidReasons?.length) return '';
	return `\n\nRECENT INVALID RESPONSE PATTERNS:\n${recentInvalidReasons.map((reason) => `- ${reason}`).join('\n')}\nAvoid repeating any of the listed mistakes. Validate JSON schema, target legality, and cooldown/range constraints before finalizing.`;
}

function buildValidActions(
	unit: MutableUnit,
	visState: ReturnType<typeof buildUnitVisibleState>,
	state: GameState,
	cooldown: number,
	effectiveRange: number
): string {
	const actions: string[] = [];
	const enemyTeam = oppositeTeam(unit.team);
	const enemyTowerPos = enemyTeam === 'A' ? state.map.towerA : state.map.towerB;

	if (tileRange(unit.position, enemyTowerPos) <= effectiveRange) {
		actions.push('ATTACK enemy_tower (IN RANGE!)');
	}

	for (const e of visState.visibleEnemies) {
		if (tileRange(unit.position, e.position) <= effectiveRange) {
			actions.push(`ATTACK ${e.id} (${e.unitClass},${e.hp}HP — in range)`);
		}
	}

	if (cooldown === 0) {
		switch (unit.unitClass) {
			case 'monk': {
				const healTargets = [...state.units.values()]
					.filter((u) => u.team === unit.team && u.alive && u.id !== unit.id &&
						u.hp < u.maxHp && euclideanDistance(unit.position, u.position) <= 2);
				for (const t of healTargets)
					actions.push(`HEAL ${t.id} (${t.hp}/${t.maxHp}HP)`);
				break;
			}
			case 'warrior': {
				const defendTargets = [...state.units.values()]
					.filter((u) => u.team === unit.team && u.alive && u.id !== unit.id &&
						euclideanDistance(unit.position, u.position) <= 2);
				for (const t of defendTargets)
					actions.push(`DEFEND ${t.id} (${t.unitClass})`);
				break;
			}
			case 'scout':
				actions.push('REVEAL (show all enemies)');
				break;
			case 'lancer':
				actions.push('PIERCE (dash + 30dmg in direction)');
				break;
			case 'archer':
				actions.push(`RAIN (AoE 10dmg, range ${effectiveRange})`);
				break;
		}
	} else {
		actions.push(`Ability on cooldown (${cooldown} rounds)`);
	}

	actions.push('MOVE toward objective/enemy');
	actions.push('WAIT');

	return `\n\nVALID ACTIONS:\n${actions.map((a) => `• ${a}`).join('\n')}`;
}

function buildCooldownTimeline(unit: MutableUnit, state: GameState): string {
	const allies = [...state.units.values()].filter((u) => u.team === unit.team && u.alive);
	const entries = allies.map((u) => {
		const cd = state.cooldowns.get(u.id) ?? 0;
		return `- ${u.id}: ${cd === 0 ? 'ability ready now' : `ability ready in ${cd} turn${cd === 1 ? '' : 's'}`}`;
	});
	return `\n\nABILITY PLANNING:\n${entries.join('\n')}`;
}

function buildActionRiskSection(unit: MutableUnit, state: GameState): string {
	const rows = buildActionRiskTable(unit, state);
	if (!rows.length) return '';
	return `\n\nRISK/REWARD ANALYSIS:\n${rows
		.map((r, idx) => `${idx + 1}. ${r.label} — risk:${r.risk}/10 reward:${r.reward}/10 (${r.note})`)
		.join('\n')}`;
}

function buildConsequenceSection(unit: MutableUnit, state: GameState): string {
	const hints = modelImmediateConsequences(unit, state);
	if (!hints.length) return '';
	return `\n\nCONSEQUENCE CHECK:\n${hints.map((h) => `- ${h.title}: ${h.details}`).join('\n')}`;
}

function buildFriendlyFireWarning(
	unit: MutableUnit,
	visState: ReturnType<typeof buildUnitVisibleState>,
	state: GameState
): string {
	if (unit.unitClass !== 'archer') return '';
	if ((state.cooldowns.get(unit.id) ?? 0) > 0) return '';
	const allies = visState.visibleAllies.filter((a) => a.alive);
	const nearbyAllies = allies.filter((a) => euclideanDistance(unit.position, a.position) <= 3);
	if (!nearbyAllies.length) return '';
	return `\n\nFRIENDLY FIRE WARNING: RAIN can hit allies in 2-tile radius. Nearby allies: ${nearbyAllies.map((a) => a.id).join(', ')}.`;
}

function buildFailurePatternSection(unit: MutableUnit, state: GameState): string {
	const patterns = buildFailurePatterns(state, unit);
	if (!patterns.length) return '';
	return `\n\nCORRECTIVE PATTERNS:\n${patterns.map((p) => `- ${p}`).join('\n')}`;
}

function buildAllyStatus(unit: MutableUnit, state: GameState): string {
	const allies = [...state.units.values()]
		.filter((u) => u.team === unit.team && u.alive && u.id !== unit.id);
	if (allies.length === 0) return '';

	const lines = allies.map((a) => {
		const cd = state.cooldowns.get(a.id) ?? 0;
		const dist = Math.round(euclideanDistance(unit.position, a.position));
		const hpPct = Math.round((a.hp / a.maxHp) * 100);
		return `- ${a.id}(${a.unitClass}) ${a.hp}/${a.maxHp}HP(${hpPct}%) pos:[${a.position}] ${dist}tiles away, CD:${cd}`;
	});

	return `\n\nALLY LOCATIONS & STATUS (always shared):\n${lines.join('\n')}`;
}

function buildTurnOrderAnalysis(unit: MutableUnit, turnOrder: string[], state: GameState): string {
	const idx = turnOrder.indexOf(unit.id);
	if (idx < 0) return '';

	const before = turnOrder.slice(0, idx);
	const after = turnOrder.slice(idx + 1);
	const enemiesBefore = before.filter((id) => {
		const u = state.units.get(id);
		return u && u.team !== unit.team && u.alive;
	}).length;
	const enemiesAfter = after.filter((id) => {
		const u = state.units.get(id);
		return u && u.team !== unit.team && u.alive;
	}).length;

	let s = `\n\nTURN ORDER: You are #${idx + 1}/${turnOrder.length}.`;
	s += enemiesBefore === 0
		? ' No enemies before you — you have initiative!'
		: ` ${enemiesBefore} enemies act before you.`;
	if (enemiesAfter > 0) s += ` ${enemiesAfter} enemies act after you.`;
	return s;
}

function buildTeamIntents(unit: MutableUnit, intents?: Map<string, string>): string {
	if (!intents?.size) return '';
	const allyIntents = [...intents.entries()]
		.filter(([id]) => {
			const u = id.startsWith(unit.team === 'A' ? 'a_' : 'b_');
			return u && id !== unit.id;
		});
	if (allyIntents.length === 0) return '';

	return `\n\nTEAM ACTIONS THIS ROUND:\n${allyIntents.map(([id, desc]) => `- ${desc}`).join('\n')}`;
}

function getUnitStatuses(unit: MutableUnit, state: GameState): string[] {
	const statuses: string[] = [];
	for (const [defendedId, warriorId] of state.activeDefends) {
		if (defendedId === unit.id) statuses.push(`defended_by:${warriorId}`);
		if (warriorId === unit.id) statuses.push(`defending:${defendedId}`);
	}
	return statuses;
}

function buildPreferredMemoryTags(unit: MutableUnit, state: GameState): string[] {
	const enemyTower = unit.team === 'A' ? state.towers.B : state.towers.A;
	const enemies = getVisibleEnemies(unit.team, state);
	const tags = new Set<string>(['general', unit.unitClass, `team_${unit.team.toLowerCase()}`]);
	if (unit.hp / unit.maxHp <= 0.35) tags.add('survival');
	if (enemies.length >= 2) tags.add('focus_fire');
	if (enemies.some((enemy) => tileRange(unit.position, enemy.position) <= unit.attackRange)) tags.add('duel');
	if (tileRange(unit.position, enemyTower.position) <= unit.attackRange + 2) tags.add('tower_push');
	if ((state.cooldowns.get(unit.id) ?? 0) === 0) tags.add('ability_window');
	if ((state.recentEvents.get(unit.id) ?? []).some((event) => event.toLowerCase().includes('killed'))) tags.add('death');
	return [...tags];
}
