// Runs the main match loop with round/turn resolution
// Tracks team intents, match memory, and event broadcasting
import type { GameState, Team, ClientUnit } from '$lib/types/game.js';
import type {
	EventEnvelope,
	ServerEvent,
	RoundStartEvent,
	RoundEndEvent,
	RoundSummary,
	MatchEndEvent,
	MatchInitEvent,
	PromptRevealEvent,
	VisibilityUpdateEvent,
	FinalMatchState
} from '$lib/types/protocol.js';
import { MAX_ROUNDS, oppositeTeam } from '$lib/types/game.js';
import { computeTurnOrder, getAliveUnitIds } from './turnOrder.js';
import { resolveTurn, type ActionProvider } from './turnResolver.js';
import { checkTowerDestruction, checkTimeoutCondition } from './winCondition.js';
import { computeEfficiency } from './efficiencyScorer.js';
import { computeVisibleTiles, getVisibleEnemies } from './fogOfWar.js';
import type { EventBroadcaster } from '../match/eventBroadcaster.js';
import { logEnemyAction, addDeathLesson, postTeamChat } from './strategicAdvisor.js';
import {
	generateMatchLessons,
	persistMatchLessons,
	getTeamKey,
	loadCrossGameLessonsPersistent
} from '../memory/matchLessons.js';
import { generateDeathReflections } from '../memory/deathReflection.js';
import { addMemoryEntry } from '../memory/unitMemory.js';
import { supabaseAdmin } from '../supabase.js';
import { updateRatingsForMatch } from '../rating/ratingUpdater.js';
import { buildFailurePatterns } from '../memory/patternMatcher.js';
import { buildProfiles, persistProfiles } from '../memory/agentProfiles.js';
import { loadRelevantMatchSummaries, persistMatchSummary } from '../memory/matchSummaryStore.js';
import {
	deriveStrategyProfile,
	loadStrategyProfile,
	persistStrategyProfile
} from '../memory/strategyProfile.js';

const TURN_DELAY_MS = 100;
const MAX_RECENT_EVENTS_PER_UNIT = 30;

export async function runMatch(
	state: GameState,
	prompts: Map<string, string>,
	broadcaster: EventBroadcaster,
	actionProvider?: ActionProvider
): Promise<void> {
	let sequenceId = 0;

	function emit(event: ServerEvent): void {
		sequenceId++;
		const envelope: EventEnvelope = {
			matchId: state.matchId,
			timestamp: Date.now(),
			sequenceId,
			payload: event
		};
		state.eventLog.push(envelope);
		broadcaster.broadcast(envelope);
	}

	const turnOrder = computeTurnOrder(state);
	emit({
		type: 'matchInit',
		map: state.map,
		unitsA: getTeamClientUnits(state, 'A'),
		unitsB: getTeamClientUnits(state, 'B'),
		towerA: { position: state.towers.A.position, hp: state.towers.A.hp },
		towerB: { position: state.towers.B.position, hp: state.towers.B.hp },
		turnOrder,
		viewerRole: 'spectator',
		matchSeed: state.matchSeed,
		maxRounds: MAX_ROUNDS
	} satisfies MatchInitEvent);

	for (const team of ['A', 'B'] as const) {
		const teamKey = getTeamKey(state, team);
		const filters = buildMatchSummaryFilters(state, team);
		const [crossGameLessons, summaries, strategyProfile] = await Promise.all([
			loadCrossGameLessonsPersistent(teamKey),
			loadRelevantMatchSummaries(teamKey, filters, 5),
			loadStrategyProfile(teamKey)
		]);
		state.crossGameLessons.set(
			team,
			[...crossGameLessons, ...summaries.map((summary) => summary.summary)].slice(-20)
		);
		state.strategyProfiles.set(team, {
			style: strategyProfile.style,
			notes: [...strategyProfile.notes, ...summaries.map((summary) => summary.summary)].slice(-10)
		});
	}

	for (let round = 1; round <= MAX_ROUNDS; round++) {
		if (state.winner) return;
		state.round = round;
		const roundTurnOrder = computeTurnOrder(state);
		const aliveUnits = getAliveUnitIds(state);

		state.globalRevealActive = { A: false, B: false };
		state.activeDefends.clear();
		state.teamChat.set('A', []);
		state.teamChat.set('B', []);
		updateDynamicTeamObjectives(state);

		emit({ type: 'roundStart', round, turnOrder: roundTurnOrder, aliveUnits });

		let damageDealtA = 0,
			damageDealtB = 0;
		let unitsKilledA = 0,
			unitsKilledB = 0;
		let abilitiesUsedA = 0,
			abilitiesUsedB = 0;
		const roundEventLog: string[] = [];
		const teamIntents = new Map<string, string>();

		for (const unitId of roundTurnOrder) {
			if (state.winner) return;
			const unit = state.units.get(unitId);
			if (!unit || !unit.alive) continue;

			const turnResult = await resolveTurn(unitId, state, prompts, teamIntents, actionProvider);
			if (state.winner) return;

			emit(turnResult.turnStart);
			emit(turnResult.turnResolve);

			const action = turnResult.turnResolve.action;
			const desc = describeAction(unitId, action);
			roundEventLog.push(desc);
			teamIntents.set(unitId, desc);
			postTeamChat(unit.team, `${unit.id}: ${desc}`, state);
			logEnemyAction(unitId, action.kind, state);

			if (unit.team === 'A') {
				if (action.kind === 'attack') damageDealtA += action.damage;
				if (action.kind === 'pierce' && action.damage) damageDealtA += action.damage;
				if (action.kind === 'rain') {
					for (const hit of action.hits) {
						if (!hit.isFriendlyFire) damageDealtA += hit.damage;
					}
				}
				if (['defend', 'pierce', 'rain', 'heal', 'reveal'].includes(action.kind)) {
					abilitiesUsedA++;
				}
			} else {
				if (action.kind === 'attack') damageDealtB += action.damage;
				if (action.kind === 'pierce' && action.damage) damageDealtB += action.damage;
				if (action.kind === 'rain') {
					for (const hit of action.hits) {
						if (!hit.isFriendlyFire) damageDealtB += hit.damage;
					}
				}
				if (['defend', 'pierce', 'rain', 'heal', 'reveal'].includes(action.kind)) {
					abilitiesUsedB++;
				}
			}

			for (const death of turnResult.deaths) {
				emit(death);
				state.scratchpads.delete(death.unitId);
				pruneCommitmentsForDeadUnit(state, death.unitId);
				const deadUnit = state.units.get(death.unitId);
				if (deadUnit?.team === 'A') unitsKilledA++;
				if (deadUnit?.team === 'B') unitsKilledB++;
				const killDesc = death.killerUnitId ? ` by ${death.killerUnitId}` : '';
				roundEventLog.push(`${death.unitId} was killed${killDesc}`);

				if (deadUnit && death.killerUnitId) {
					const killer = state.units.get(death.killerUnitId);
					if (killer)
						addDeathLesson(
							deadUnit.team,
							`${deadUnit.unitClass} killed by ${killer.unitClass} at [${deadUnit.position}] R${round}`,
							state
						);
				}
			}

			if (turnResult.towerDamage) {
				emit(turnResult.towerDamage);
				roundEventLog.push(
					`Tower ${turnResult.towerDamage.tower} took ${turnResult.towerDamage.damage} damage (${turnResult.towerDamage.hpAfter} HP left)`
				);
			}

			for (const cd of turnResult.cooldownUpdates) emit(cd);

			for (const team of ['A', 'B'] as const) {
				emit({
					type: 'visibilityUpdate',
					visibleTiles: [...computeVisibleTiles(team, state)].map((k) => {
						const [x, y] = k.split(',').map(Number);
						return [x, y] as const;
					}),
					visibleEnemies: getVisibleEnemies(team, state).map((e) => ({
						id: e.id,
						name: e.name,
						unitClass: e.unitClass,
						team: e.team,
						hp: e.hp,
						maxHp: e.maxHp,
						position: e.position,
						alive: e.alive,
						cooldownRemaining: state.cooldowns.get(e.id) ?? 0
					}))
				} satisfies VisibilityUpdateEvent);
			}

			const towerResult = checkTowerDestruction(state);
			if (towerResult) {
				state.winner = towerResult.winner;
				accumulateEvents(state, roundEventLog, round);
				await emitMatchEnd(state, towerResult.winner, towerResult.winCondition, prompts, emit);
				await finalizeMatch(state);
				return;
			}

			await sleep(TURN_DELAY_MS);
		}

		accumulateEvents(state, roundEventLog, round);

		for (const [unitId, cd] of state.cooldowns) {
			if (cd > 0) state.cooldowns.set(unitId, cd - 1);
		}

		const roundSummary: RoundSummary = {
			damageDealtA,
			damageDealtB,
			unitsKilledA,
			unitsKilledB,
			abilitiesUsedA,
			abilitiesUsedB
		};

		const roundEnd: RoundEndEvent = {
			type: 'roundEnd',
			round,
			towerAHp: state.towers.A.hp,
			towerBHp: state.towers.B.hp,
			roundSummary
		};
		emit(roundEnd);

		if (round === MAX_ROUNDS) {
			const timeoutResult = checkTimeoutCondition(state);
			if (timeoutResult) {
				state.winner = timeoutResult.winner;
				await emitMatchEnd(state, timeoutResult.winner, timeoutResult.winCondition, prompts, emit);
				await finalizeMatch(state);
				return;
			}
		}
	}
}

async function emitMatchEnd(
	state: GameState,
	winner: Team | 'draw',
	winCondition: string,
	prompts: Map<string, string>,
	emit: (event: ServerEvent) => void
): Promise<void> {
	const efficiencyA = computeEfficiency(state, 'A');
	const efficiencyB = computeEfficiency(state, 'B');

	const finalState: FinalMatchState = {
		towerAHp: state.towers.A.hp,
		towerBHp: state.towers.B.hp,
		survivingUnitsA: getTeamClientUnits(state, 'A').filter((u) => u.alive),
		survivingUnitsB: getTeamClientUnits(state, 'B').filter((u) => u.alive),
		totalRounds: state.round
	};

	// Compute Glicko-2 rating changes for ranked matches
	let ratingChangeA = 0;
	let ratingChangeB = 0;
	if (state.matchType === 'ranked') {
		try {
			const outcome = winner === 'A' ? 'A' : winner === 'B' ? 'B' : 'draw';
			const result = await updateRatingsForMatch(
				state.matchId,
				state.teams.A.playerId,
				state.teams.B.playerId,
				outcome
			);
			ratingChangeA = result.changeA;
			ratingChangeB = result.changeB;
		} catch (err) {
			console.error(`Rating update failed for match ${state.matchId}:`, err);
		}
	}

	const matchEnd: MatchEndEvent = {
		type: 'matchEnd',
		winner,
		winCondition: winCondition as MatchEndEvent['winCondition'],
		finalState,
		efficiencyA: efficiencyA.total,
		efficiencyB: efficiencyB.total,
		ratingChangeA,
		ratingChangeB
	};
	emit(matchEnd);

	await supabaseAdmin
		.from('matches')
		.update({
			status: 'finished',
			winner,
			win_condition: winCondition,
			finished_at: new Date().toISOString()
		})
		.eq('id', state.matchId);

	const promptMap: Record<string, string> = {};
	for (const [unitId, prompt] of prompts) promptMap[unitId] = prompt;
	emit({ type: 'promptReveal', prompts: promptMap } satisfies PromptRevealEvent);
}

function getTeamClientUnits(state: GameState, team: Team): ClientUnit[] {
	const units: ClientUnit[] = [];
	for (const unit of state.units.values()) {
		if (unit.team === team) {
			units.push({
				id: unit.id,
				name: unit.name,
				unitClass: unit.unitClass,
				team: unit.team,
				hp: unit.hp,
				maxHp: unit.maxHp,
				position: unit.position,
				alive: unit.alive,
				cooldownRemaining: state.cooldowns.get(unit.id) ?? 0
			});
		}
	}
	return units;
}

function accumulateEvents(state: GameState, roundEvents: string[], round: number): void {
	const prefix = `[R${round}] `;
	const tagged = roundEvents.map((e) => prefix + e);
	for (const unit of state.units.values()) {
		if (!unit.alive) continue;
		const existing = state.recentEvents.get(unit.id) ?? [];
		const merged = [...existing, ...tagged].slice(-MAX_RECENT_EVENTS_PER_UNIT);
		state.recentEvents.set(unit.id, merged);
	}
}

function describeAction(
	unitId: string,
	action: import('$lib/types/protocol.js').ResolvedAction
): string {
	switch (action.kind) {
		case 'move':
			return `${unitId} moved to [${action.to[0]},${action.to[1]}]`;
		case 'attack':
			return `${unitId} attacked ${action.actualTargetId ?? action.targetId} for ${action.damage} dmg`;
		case 'defend':
			return `${unitId} defending ${action.targetAllyId}`;
		case 'pierce':
			return action.hitEnemy && action.hitEnemyId
				? `${unitId} pierced ${action.hitEnemyId} for ${action.damage} dmg`
				: `${unitId} used PIERCE (missed)`;
		case 'rain':
			return `${unitId} RAIN at [${action.targetTile[0]},${action.targetTile[1]}] hitting ${action.hits.length}`;
		case 'heal':
			return `${unitId} healed ${action.targetAllyId} for ${action.healAmount}`;
		case 'reveal':
			return `${unitId} used REVEAL`;
		case 'wait':
			return action.reason === 'intentional'
				? `${unitId} waited`
				: `${unitId} forced wait (${action.reason})`;
	}
}

async function persistLessons(state: GameState): Promise<void> {
	const summaryWrites: Promise<void>[] = [];
	for (const team of ['A', 'B'] as const) {
		const teamKey = getTeamKey(state, team);
		const lessons = [...generateMatchLessons(state, team), ...generateTacticalLessons(state, team)];
		persistMatchLessons(teamKey, lessons);
		const summaryContext = buildMatchSummaryFilters(state, team);
		summaryWrites.push(
			persistMatchSummary(
				teamKey,
				state.matchId,
				summaryContext.matchType,
				summaryContext.enemyComp,
				summaryContext.mapShape,
				buildTeamMatchSummary(state, team, lessons)
			)
		);
	}
	generateDeathReflections(state, state.unitSlotMapping);
	const createdAt = new Date().toISOString();
	for (const [unitId, scratchpad] of state.scratchpads) {
		const slotId = state.unitSlotMapping.get(unitId);
		const compact = scratchpad.trim().replace(/\s+/g, ' ');
		const unit = state.units.get(unitId);
		if (!slotId || !compact) continue;
		const context = unit ? buildMatchSummaryFilters(state, unit.team) : undefined;
		addMemoryEntry(slotId, {
			matchId: state.matchId,
			round: state.round,
			event: 'note',
			content: `Scratchpad: M${state.matchId} R${state.round} ${compact}`.slice(0, 220),
			createdAt,
			tags: unit
				? ['scratchpad', 'plan', unit.unitClass, `team_${unit.team.toLowerCase()}`]
				: ['scratchpad', 'plan'],
			context
		});
	}
	await Promise.all(summaryWrites);
}

function generateTacticalLessons(state: GameState, team: Team): string[] {
	const teamTurnResolves = state.eventLog
		.filter(
			(e) => e.payload.type === 'turnResolve' && state.units.get(e.payload.unitId)?.team === team
		)
		.map((e) => e.payload as import('$lib/types/protocol.js').TurnResolveEvent);
	const waits = teamTurnResolves.filter((e) => e.action.kind === 'wait').length;
	const efficiency = computeEfficiency(state, team);
	const lessons: string[] = [];
	if (teamTurnResolves.length && waits / teamTurnResolves.length >= 0.35)
		lessons.push(
			`High uncertainty (${waits}/${teamTurnResolves.length} waits) — prefer safe movement over waiting.`
		);
	if (efficiency.objectiveProgress < 30)
		lessons.push('Objective pressure too low — increase tower path commitment in mid/late rounds.');
	if (efficiency.unitPreservation < 40)
		lessons.push('Survival too low — reduce isolation and retreat earlier when below 30% HP.');
	return lessons;
}

async function finalizeMatch(state: GameState): Promise<void> {
	await persistLessons(state);
	await Promise.all([
		persistReplayArtifacts(state),
		persistFailurePatterns(state),
		persistProfiles(buildProfiles(state)),
		persistTeamStrategyProfiles(state)
	]);
}

async function persistReplayArtifacts(state: GameState): Promise<void> {
	const matchEvents = state.eventLog.map((e) => ({
		match_id: e.matchId,
		sequence_id: e.sequenceId,
		event_type: e.payload.type,
		payload: e.payload
	}));
	if (matchEvents.length) {
		const { error } = await supabaseAdmin
			.from('match_events')
			.upsert(matchEvents, { onConflict: 'match_id,sequence_id' });
		if (error) console.error('Failed to persist replay events:', error);
	}

	const efficiencyA = computeEfficiency(state, 'A');
	const efficiencyB = computeEfficiency(state, 'B');

	// Extract rating changes from the matchEnd event (already computed for ranked matches)
	const matchEndEvent = state.eventLog.find((e) => e.payload.type === 'matchEnd');
	const ratingA = (matchEndEvent?.payload as MatchEndEvent | undefined)?.ratingChangeA ?? 0;
	const ratingB = (matchEndEvent?.payload as MatchEndEvent | undefined)?.ratingChangeB ?? 0;

	const { error: resultError } = await supabaseAdmin.from('match_results').upsert(
		{
			match_id: state.matchId,
			tower_a_hp: state.towers.A.hp,
			tower_b_hp: state.towers.B.hp,
			total_rounds: state.round,
			efficiency_a: efficiencyA.total,
			efficiency_b: efficiencyB.total,
			rating_change_a: ratingA,
			rating_change_b: ratingB
		},
		{ onConflict: 'match_id' }
	);
	if (resultError) console.error('Failed to persist match result:', resultError);
}

async function persistFailurePatterns(state: GameState): Promise<void> {
	const rows: { slot_id: string; pattern: string }[] = [];
	const createdAt = new Date().toISOString();
	for (const unit of state.units.values()) {
		const slotId = state.unitSlotMapping.get(unit.id);
		if (!slotId) continue;
		const context = buildMatchSummaryFilters(state, unit.team);
		for (const pattern of buildFailurePatterns(state, unit)) {
			rows.push({ slot_id: slotId, pattern });
			addMemoryEntry(slotId, {
				matchId: state.matchId,
				round: state.round,
				event: 'lesson',
				content: pattern,
				createdAt,
				tags: ['lesson', 'failure_pattern', unit.unitClass, `team_${unit.team.toLowerCase()}`],
				context
			});
		}
	}
	if (!rows.length) return;
	const { error } = await supabaseAdmin.from('agent_failure_patterns').insert(rows);
	if (error) console.error('Failed to persist failure patterns:', error);
}

async function persistTeamStrategyProfiles(state: GameState): Promise<void> {
	await Promise.all(
		(['A', 'B'] as const).map(async (team) => {
			const teamKey = getTeamKey(state, team);
			const derived = deriveStrategyProfile(state, team);
			state.strategyProfiles.set(team, derived);
			await persistStrategyProfile(teamKey, derived);
		})
	);
}

function buildMatchSummaryFilters(
	state: GameState,
	team: Team
): {
	matchType: string;
	enemyComp: string;
	mapShape: string;
} {
	const enemyTeam = oppositeTeam(team);
	const enemyComp = [...state.units.values()]
		.filter((unit) => unit.team === enemyTeam)
		.reduce<Record<string, number>>((acc, unit) => {
			acc[unit.unitClass] = (acc[unit.unitClass] ?? 0) + 1;
			return acc;
		}, {});
	const enemyCompText = Object.entries(enemyComp)
		.sort((a, b) => a[0].localeCompare(b[0]))
		.map(([unitClass, count]) => `${unitClass}:${count}`)
		.join(',');
	const dx = state.map.towerB[0] - state.map.towerA[0];
	const dy = state.map.towerB[1] - state.map.towerA[1];
	const mapShape =
		Math.abs(dx) > Math.abs(dy) * 1.5
			? 'horizontal'
			: Math.abs(dy) > Math.abs(dx) * 1.5
				? 'vertical'
				: 'diagonal';
	const lowerMatchId = state.matchId.toLowerCase();
	const matchType = lowerMatchId.includes('tutorial')
		? 'tutorial'
		: lowerMatchId.includes('test')
			? 'test'
			: lowerMatchId.includes('quick')
				? 'quick_play'
				: 'ranked';
	return {
		matchType,
		enemyComp: enemyCompText || 'unknown',
		mapShape: `${state.map.width}x${state.map.height}-${mapShape}`
	};
}

function buildTeamMatchSummary(state: GameState, team: Team, lessons: string[]): string {
	const enemyTeam = oppositeTeam(team);
	const teamUnitsAlive = [...state.units.values()].filter(
		(unit) => unit.team === team && unit.alive
	).length;
	const enemyUnitsAlive = [...state.units.values()].filter(
		(unit) => unit.team === enemyTeam && unit.alive
	).length;
	const strategyStyle = state.strategyProfiles.get(team)?.style ?? 'balanced';
	return [
		`Result:${state.winner === team ? 'win' : state.winner === 'draw' ? 'draw' : 'loss'} R${state.round}`,
		`Tower:${state.towers[team].hp}-${state.towers[enemyTeam].hp}`,
		`Units:${teamUnitsAlive}-${enemyUnitsAlive}`,
		`Style:${strategyStyle}`,
		`Lessons:${lessons.slice(0, 4).join(' | ')}`
	]
		.join(' ; ')
		.slice(0, 1200);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function pruneCommitmentsForDeadUnit(state: GameState, deadUnitId: string): void {
	state.teamCommitments.delete(deadUnitId);
	for (const [unitId, commitment] of state.teamCommitments) {
		if (commitment.includes(deadUnitId)) state.teamCommitments.delete(unitId);
	}
}

function updateDynamicTeamObjectives(state: GameState): void {
	for (const team of ['A', 'B'] as const) {
		const enemyTeam = oppositeTeam(team);
		const allies = [...state.units.values()].filter((u) => u.team === team && u.alive);
		const enemies = [...state.units.values()].filter((u) => u.team === enemyTeam && u.alive);
		const friendlyTower = state.towers[team];
		const enemyTower = state.towers[enemyTeam];
		const threatsNearTower = enemies.filter(
			(u) =>
				Math.round(
					Math.hypot(
						u.position[0] - friendlyTower.position[0],
						u.position[1] - friendlyTower.position[1]
					)
				) <= 7
		).length;

		const defenseBias = friendlyTower.hp < enemyTower.hp - 10 || threatsNearTower >= 2;
		const attackerCount = Math.max(1, Math.ceil(allies.length * (defenseBias ? 0.45 : 0.65)));
		const defenderCount = Math.max(1, allies.length - attackerCount);

		const warriors = allies.filter((u) => u.unitClass === 'warrior').map((u) => u.id);
		const monks = allies.filter((u) => u.unitClass === 'monk').map((u) => u.id);
		const scouts = allies.filter((u) => u.unitClass === 'scout').map((u) => u.id);
		const attackers = allies
			.filter(
				(u) => u.unitClass === 'lancer' || u.unitClass === 'scout' || u.unitClass === 'warrior'
			)
			.slice(0, attackerCount)
			.map((u) => u.id);
		const defenders = allies
			.filter((u) => !attackers.includes(u.id))
			.slice(0, defenderCount)
			.map((u) => u.id);

		const objective = [
			`Round ${state.round} objective: split into ${attackers.length} attackers and ${defenders.length} defenders.`,
			`Attack group: ${attackers.join(', ') || 'none'}; defense group: ${defenders.join(', ') || 'none'}.`,
			`Warriors (${warriors.join(', ') || 'none'}) hold frontline and peel for monk/archer.`,
			`Monks (${monks.join(', ') || 'none'}) stay 1-2 tiles behind warrior and do not initiate dive.`,
			`Scouts (${scouts.join(', ') || 'none'}) flank for vision and synchronize engage calls.`,
			defenseBias
				? 'Tower under pressure: prioritize defense first, then counter-push.'
				: 'Tower pressure manageable: maintain defense anchor while advancing attack lane.'
		].join(' ');

		state.teamObjectives.set(team, objective);
	}
}
