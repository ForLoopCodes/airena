// Computes per-unit tactical directives for team coordination
// Handles kill priority, roles, retreat, combos, and cross-game learning
import type { GameState, MutableUnit, Team } from '$lib/types/game.js';
import { euclideanDistance, tileRange, oppositeTeam, BASE_STATS, MAX_ROUNDS } from '$lib/types/game.js';
import { getVisibleEnemies } from './fogOfWar.js';
import { getComboDirective } from './comboDetector.js';

type KillTarget = { id: string; unitClass: string; hp: number; score: number; dist: number };

const ROLE_DIRECTIVES: Record<string, string> = {
	warrior: 'TANK — Frontline. Absorb damage, DEFEND injured allies, position between enemies and squishies.',
	lancer: 'ASSASSIN — Flank and burst squishies. Use PIERCE on archers/monks. Avoid warriors.',
	archer: 'DPS — Stay behind warrior. Attack from max range. Use RAIN on clusters. Seek elevation.',
	monk: 'SUPPORT — Stay within 2 tiles of injured allies. HEAL priority: lowest HP first. Avoid combat.',
	scout: 'RECON — Reveal enemies when team is blind. Track positions. Use bush speed. Avoid fights.'
};

export function buildStrategicBriefing(unit: MutableUnit, state: GameState): string {
	const team = unit.team;
	const allies = [...state.units.values()].filter(u => u.team === team && u.alive && u.id !== unit.id);
	const enemies = getVisibleEnemies(team, state);
	const enemyTeam = oppositeTeam(team);
	const sections: string[] = [];

	sections.push(computePhase(state));
	sections.push(computeDynamicRole(unit, state));
	sections.push(`YOUR ROLE: ${ROLE_DIRECTIVES[unit.unitClass]}`);

	const splitPlan = computeTeamSplitPlan(unit, allies, state);
	if (splitPlan) sections.push(splitPlan);

	const formationPlan = computeFormationAssignments(unit, allies, state);
	if (formationPlan) sections.push(formationPlan);

	const bodyguardPlan = computeBodyguardDirective(unit, allies, state);
	if (bodyguardPlan) sections.push(bodyguardPlan);

	const scoutFlank = computeScoutFlankDirective(unit, state);
	if (scoutFlank) sections.push(scoutFlank);

	const defenseTrigger = computeTowerDefenseTrigger(unit, state);
	if (defenseTrigger) sections.push(defenseTrigger);

	const focusLock = computeFocusFireLock(unit, enemies, state);
	if (focusLock) sections.push(focusLock);

	const antiClump = computeAntiClumpDirective(unit, allies);
	if (antiClump) sections.push(antiClump);

	const stagger = computeStaggeredEngagementDirective(unit, state);
	if (stagger) sections.push(stagger);

	const focus = computeFocusTarget(unit, enemies);
	if (focus) sections.push(focus);

	const retreat = checkRetreat(unit, allies, state);
	if (retreat) sections.push(retreat);

	const rush = checkTowerRush(allies, enemies, state.towers[enemyTeam].hp, state);
	if (rush) sections.push(rush);

	const pincer = detectPincer(unit, allies, enemies);
	if (pincer) sections.push(pincer);

	const heal = computeHealDirective(unit, allies, state);
	if (heal) sections.push(heal);

	const combo = detectCombo(unit, allies, enemies, state);
	if (combo) sections.push(combo);

	const formation = computeFormationHint(unit, allies);
	if (formation) sections.push(formation);

	const isolation = computeIsolationAlert(unit, allies);
	if (isolation) sections.push(isolation);

	sections.push(computeWinState(state, team));

	const sync = computeAbilitySync(allies, state);
	if (sync) sections.push(sync);

	const predictions = formatEnemyPredictions(state, team);
	if (predictions) sections.push(predictions);

	const lessons = state.deathLessons.get(team);
	if (lessons?.length) sections.push(`FALLEN ALLY LESSONS:\n${lessons.slice(-5).map(l => `- ${l}`).join('\n')}`);

	const chat = state.teamChat.get(team);
	if (chat?.length) sections.push(`TEAM COMMS:\n${chat.slice(-8).map(m => `- ${m}`).join('\n')}`);

	const crossGame = state.crossGameLessons.get(team);
	if (crossGame?.length) sections.push(`PAST GAME LESSONS:\n${crossGame.slice(-8).map(l => `- ${l}`).join('\n')}`);

	return '\n\nSTRATEGIC BRIEFING:\n' + sections.join('\n\n');
}

function computePhase(state: GameState): string {
	const progress = state.round / MAX_ROUNDS;
	if (progress <= 0.3) return 'PHASE: EARLY — Group up, establish vision, avoid isolated fights.';
	if (progress <= 0.7) return 'PHASE: MID — Engage enemies, secure kills, push toward tower.';
	return 'PHASE: LATE — All-in tower push. Every action must count. No time to waste.';
}

function computeFocusTarget(unit: MutableUnit, enemies: MutableUnit[]): string | null {
	if (enemies.length === 0) return null;

	const scored: KillTarget[] = enemies.map(e => {
		const dist = euclideanDistance(unit.position, e.position);
		const inRange = tileRange(unit.position, e.position) <= unit.attackRange;
		return {
			id: e.id,
			unitClass: e.unitClass,
			hp: e.hp,
			score: (BASE_STATS[e.unitClass].damage / Math.max(e.hp, 1)) * (inRange ? 3 : 1) * (e.hp <= unit.damage ? 5 : 1),
			dist
		};
	}).sort((a, b) => b.score - a.score);

	const top = scored[0];
	const killable = top.hp <= unit.damage ? ' *** ONE-SHOT KILL ***' : '';
	return `PRIORITY TARGET: ${top.id}(${top.unitClass},${top.hp}HP) — threat score:${top.score.toFixed(1)}${killable}\n` +
		`All targets: ${scored.slice(0, 3).map(t => `${t.id}(${t.hp}HP,${Math.round(t.dist)}tiles)`).join(', ')}`;
}

function checkRetreat(unit: MutableUnit, allies: MutableUnit[], state: GameState): string | null {
	if (unit.hp / unit.maxHp >= 0.3) return null;

	const monk = allies.find(a => a.unitClass === 'monk' && euclideanDistance(unit.position, a.position) <= 2);
	if (monk) return `LOW HP but monk ${monk.id} in heal range — HOLD POSITION for healing.`;

	const friendlyTower = state.towers[unit.team];
	return `⚠️ RETREAT — You are at ${Math.round(unit.hp / unit.maxHp * 100)}% HP with no healer nearby. Fall back toward friendly tower [${friendlyTower.position}].`;
}

function checkTowerRush(allies: MutableUnit[], enemies: MutableUnit[], enemyTowerHp: number, state: GameState): string | null {
	const aliveEnemies = enemies.length;
	const allEnemyAlive = [...state.units.values()].filter(u => u.team !== allies[0]?.team && u.alive).length;

	if (allEnemyAlive <= 2 || enemyTowerHp <= 30)
		return `🏰 TOWER RUSH — Enemy has ${allEnemyAlive} units alive, tower at ${enemyTowerHp}HP. ALL UNITS: ignore enemies, destroy tower NOW.`;

	return null;
}

function detectPincer(unit: MutableUnit, allies: MutableUnit[], enemies: MutableUnit[]): string | null {
	for (const enemy of enemies) {
		const ex = enemy.position[0], ey = enemy.position[1];
		const ux = unit.position[0], uy = unit.position[1];

		for (const ally of allies) {
			const ax = ally.position[0], ay = ally.position[1];
			const unitSide = Math.sign(ux - ex) || Math.sign(uy - ey);
			const allySide = Math.sign(ax - ex) || Math.sign(ay - ey);

			if (unitSide !== 0 && allySide !== 0 && unitSide !== allySide &&
				euclideanDistance(unit.position, enemy.position) <= 5 &&
				euclideanDistance(ally.position, enemy.position) <= 5) {
				return `🔱 PINCER: You and ${ally.id} are on opposite sides of ${enemy.id}(${enemy.unitClass},${enemy.hp}HP). Attack simultaneously for guaranteed pressure.`;
			}
		}
	}
	return null;
}

function computeHealDirective(unit: MutableUnit, allies: MutableUnit[], state: GameState): string | null {
	if (unit.unitClass === 'monk') {
		const hurtAllies = allies
			.filter(a => a.hp < a.maxHp && euclideanDistance(unit.position, a.position) <= 4)
			.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);

		if (hurtAllies.length === 0) return null;
		const urgent = hurtAllies[0];
		const inRange = euclideanDistance(unit.position, urgent.position) <= 2;
		return inRange
			? `💚 HEAL NOW: ${urgent.id}(${urgent.hp}/${urgent.maxHp}HP) is in range. Heal immediately.`
			: `💚 HEAL NEEDED: Move toward ${urgent.id}(${urgent.hp}/${urgent.maxHp}HP) at [${urgent.position}] — ${Math.round(euclideanDistance(unit.position, urgent.position))} tiles away.`;
	}

	if (unit.hp / unit.maxHp < 0.5) {
		const monk = allies.find(a => a.unitClass === 'monk');
		if (monk && (state.cooldowns.get(monk.id) ?? 0) === 0) {
			const dist = Math.round(euclideanDistance(unit.position, monk.position));
			return dist <= 2
				? `💚 HOLD POSITION — ${monk.id} can heal you this turn.`
				: `💚 MOVE TOWARD HEALER: ${monk.id} is ${dist} tiles away at [${monk.position}]. Get within 2 tiles.`;
		}
	}
	return null;
}

function detectCombo(unit: MutableUnit, allies: MutableUnit[], enemies: MutableUnit[], state: GameState): string | null {
	if (enemies.length === 0) return null;
	return getComboDirective(unit, allies, state);
}

function computeWinState(state: GameState, team: Team): string {
	const enemyTeam = oppositeTeam(team);
	const towerDiff = state.towers[team].hp - state.towers[enemyTeam].hp;
	const aliveAllies = [...state.units.values()].filter(u => u.team === team && u.alive).length;
	const aliveEnemies = [...state.units.values()].filter(u => u.team === enemyTeam && u.alive).length;
	const unitAdv = aliveAllies - aliveEnemies;
	const roundsLeft = MAX_ROUNDS - state.round;

	let assessment: string;
	if (towerDiff > 30 && unitAdv >= 1) assessment = 'WINNING — maintain pressure, play safe, protect tower lead.';
	else if (towerDiff < -30 && unitAdv <= -1) assessment = 'LOSING — need aggressive plays. Take risks. Focus tower.';
	else if (unitAdv >= 2) assessment = `UNIT ADVANTAGE (${aliveAllies}v${aliveEnemies}) — use numbers to overwhelm.`;
	else if (unitAdv <= -2) assessment = `OUTNUMBERED (${aliveAllies}v${aliveEnemies}) — play defensive, avoid isolated fights.`;
	else assessment = 'EVEN — play smart, look for opportunities.';

	return `GAME STATE: Tower HP ${state.towers[team].hp}v${state.towers[enemyTeam].hp}, Units ${aliveAllies}v${aliveEnemies}, ${roundsLeft} rounds left. ${assessment}`;
}

function computeAbilitySync(allies: MutableUnit[], state: GameState): string | null {
	const ready: string[] = [];
	const timeline: string[] = [];
	for (const a of allies) {
		const cd = state.cooldowns.get(a.id) ?? 0;
		if (cd === 0 && ['lancer', 'archer', 'scout', 'monk'].includes(a.unitClass))
			ready.push(`${a.id}(${a.unitClass.toUpperCase()} ability ready)`);
		else if (cd === 1)
			ready.push(`${a.id}(${a.unitClass.toUpperCase()} ready next turn)`);
		timeline.push(`${a.id}:${cd === 0 ? 'ready now' : `ready in ${cd} turn${cd === 1 ? '' : 's'}`}`);
	}
	if (!timeline.length) return null;
	const sync = ready.length >= 2 ? `ABILITY SYNC: ${ready.join(', ')} — coordinate for max impact.` : 'ABILITY SYNC: staggered cooldowns, set up for next turn.';
	return `${sync}\nABILITY TIMELINE: ${timeline.join(', ')}`;
}

function computeFormationHint(unit: MutableUnit, allies: MutableUnit[]): string | null {
	if (!allies.length) return null;
	const distances = allies.map((a) => euclideanDistance(unit.position, a.position));
	const avg = distances.reduce((s, d) => s + d, 0) / distances.length;
	if (avg <= 3.5) return 'FORMATION: Team spacing is stable. Keep pressure while maintaining support range.';
	return `FORMATION: Team is spread (avg ${avg.toFixed(1)} tiles). Regroup within 3-4 tiles to reduce pickoffs.`;
}

function computeIsolationAlert(unit: MutableUnit, allies: MutableUnit[]): string | null {
	if (!allies.length) return null;
	const nearest = Math.min(...allies.map((a) => euclideanDistance(unit.position, a.position)));
	if (nearest <= 4) return null;
	return `ISOLATION ALERT: nearest ally is ${Math.round(nearest)} tiles away. Move toward team before committing.`;
}

function computeDynamicRole(unit: MutableUnit, state: GameState): string {
	const enemyAlive = [...state.units.values()].filter((u) => u.team !== unit.team && u.alive);
	const enemyLancers = enemyAlive.filter((u) => u.unitClass === 'lancer').length;
	const enemyArchers = enemyAlive.filter((u) => u.unitClass === 'archer').length;
	const losing = state.towers[unit.team].hp + 10 < state.towers[oppositeTeam(unit.team)].hp;
	if (losing) return 'DYNAMIC ROLE: Comeback mode. Trade HP for tempo and objective pressure.';
	if (enemyLancers >= 2 && unit.unitClass !== 'warrior') return 'DYNAMIC ROLE: Anti-pierce spacing mode. Avoid straight-line exposure.';
	if (enemyArchers >= 2 && (unit.unitClass === 'lancer' || unit.unitClass === 'scout')) return 'DYNAMIC ROLE: Backline disruptor. Prioritize archer pressure.';
	return 'DYNAMIC ROLE: Standard execution with team-coordinated pressure.';
}

function computeTeamSplitPlan(unit: MutableUnit, allies: MutableUnit[], state: GameState): string | null {
	const teamUnits = [unit, ...allies];
	const attackers = teamUnits.filter((u) => u.unitClass === 'lancer' || u.unitClass === 'scout' || u.unitClass === 'warrior');
	const defenders = teamUnits.filter((u) => u.unitClass === 'monk' || u.unitClass === 'archer' || u.unitClass === 'warrior');
	const enemyTower = state.towers[oppositeTeam(unit.team)];
	const friendlyTower = state.towers[unit.team];
	const towerPressure = friendlyTower.hp < enemyTower.hp - 15 || friendlyTower.hp <= 45;
	const mode = towerPressure ? 'defense-skewed split' : 'balanced split';
	const youAreAttack = attackers.some((u) => u.id === unit.id) && !towerPressure;
	const youAreDefense = defenders.some((u) => u.id === unit.id) && (towerPressure || !youAreAttack);
	const yourLane = youAreAttack ? 'ATTACK SQUAD' : youAreDefense ? 'DEFENSE SQUAD' : 'FLEX SQUAD';
	return `TEAM SPLIT (${mode}): Attack squad=${attackers.map((u) => u.id).join(', ')} | Defense squad=${defenders.map((u) => u.id).join(', ')} | YOUR ASSIGNMENT: ${yourLane}.`;
}

function computeFormationAssignments(unit: MutableUnit, allies: MutableUnit[], state: GameState): string | null {
	const warriors = [unit, ...allies].filter((u) => u.unitClass === 'warrior');
	if (!warriors.length) return null;
	const anchor = warriors[0];
	if (unit.unitClass === 'monk') {
		const dist = Math.round(euclideanDistance(unit.position, anchor.position));
		if (dist <= 2) return `FORMATION SLOT: Stay directly behind ${anchor.id} and preserve 1-2 tile support distance.`;
		return `FORMATION SLOT: Reposition behind ${anchor.id}; current separation ${dist} tiles is too high for stable healing.`;
	}
	if (unit.unitClass === 'archer') {
		const dist = Math.round(euclideanDistance(unit.position, anchor.position));
		return dist <= 4
			? `FORMATION SLOT: Keep ${anchor.id} as screen and fire from protected backline angle.`
			: `FORMATION SLOT: Close distance to ${anchor.id} to restore frontline screen before committing.`;
	}
	if (unit.unitClass === 'warrior') {
		const monk = [unit, ...allies].find((u) => u.unitClass === 'monk');
		if (monk) return `FORMATION SLOT: Anchor frontline and keep lane between enemies and monk ${monk.id}.`;
	}
	return null;
}

function computeBodyguardDirective(unit: MutableUnit, allies: MutableUnit[], state: GameState): string | null {
	if (unit.unitClass !== 'warrior') return null;
	const candidates = allies
		.filter((a) => a.unitClass === 'monk' || a.unitClass === 'archer')
		.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
	const protect = candidates[0];
	if (!protect) return null;
	const dist = Math.round(euclideanDistance(unit.position, protect.position));
	const defendReady = (state.cooldowns.get(unit.id) ?? 0) === 0;
	return defendReady
		? `BODYGUARD: Prioritize protecting ${protect.id} (${protect.unitClass}) and use DEFEND if they are focused.`
		: `BODYGUARD: Stay within 2 tiles of ${protect.id}; DEFEND unavailable for ${state.cooldowns.get(unit.id) ?? 0} turns.`;
}

function computeScoutFlankDirective(unit: MutableUnit, state: GameState): string | null {
	if (unit.unitClass !== 'scout') return null;
	const enemyTower = state.towers[oppositeTeam(unit.team)];
	const dx = enemyTower.position[0] - unit.position[0];
	const dy = enemyTower.position[1] - unit.position[1];
	const flank = Math.abs(dx) > Math.abs(dy)
		? [unit.position[0], unit.position[1] + (dy >= 0 ? 2 : -2)]
		: [unit.position[0] + (dx >= 0 ? 2 : -2), unit.position[1]];
	const revealReady = (state.cooldowns.get(unit.id) ?? 0) === 0;
	return revealReady
		? `SCOUT FLANK: Take side angle toward [${flank[0]},${flank[1]}] and trigger REVEAL before full team commit.`
		: `SCOUT FLANK: Hold side-vision lane near [${flank[0]},${flank[1]}] until REVEAL is ready.`;
}

function computeTowerDefenseTrigger(unit: MutableUnit, state: GameState): string | null {
	const friendlyTower = state.towers[unit.team];
	const enemyThreats = [...state.units.values()]
		.filter((u) => u.team !== unit.team && u.alive)
		.filter((u) => euclideanDistance(u.position, friendlyTower.position) <= 7);
	if (!enemyThreats.length) return null;
	const threatClasses = enemyThreats.map((u) => `${u.id}(${u.unitClass})`).join(', ');
	return `TOWER DEFENSE TRIGGER: ${enemyThreats.length} enemies threatening friendly tower (${threatClasses}). Shift at least two units to peel/zone.`;
}

function computeFocusFireLock(unit: MutableUnit, enemies: MutableUnit[], state: GameState): string | null {
	if (!enemies.length) return null;
	const target = enemies
		.filter((e) => e.unitClass !== 'warrior' || e.hp <= 30)
		.sort((a, b) => {
			const aScore = BASE_STATS[a.unitClass].damage * 2 + (a.hp <= unit.damage ? 20 : 0) - euclideanDistance(unit.position, a.position);
			const bScore = BASE_STATS[b.unitClass].damage * 2 + (b.hp <= unit.damage ? 20 : 0) - euclideanDistance(unit.position, b.position);
			return bScore - aScore;
		})[0] ?? enemies[0];
	const locked = state.teamCommitments.get(unit.id)?.includes(target.id) ?? false;
	return locked
		? `FOCUS FIRE LOCK: Continue commitment on ${target.id} until eliminated or out of vision.`
		: `FOCUS FIRE LOCK: Coordinate damage into ${target.id} (${target.unitClass}, ${target.hp}HP) before swapping targets.`;
}

function computeAntiClumpDirective(unit: MutableUnit, allies: MutableUnit[]): string | null {
	if (!allies.length) return null;
	const distList = allies.map((ally) => euclideanDistance(unit.position, ally.position));
	const closeCount = distList.filter((d) => d <= 1.8).length;
	if (closeCount >= 2) return 'ANTI-CLUMP: Too many allies stacked nearby. Spread to 2-4 tile spacing to reduce AoE punish.';
	return null;
}

function computeStaggeredEngagementDirective(unit: MutableUnit, state: GameState): string | null {
	const turnOrder = [...state.units.values()]
		.filter((u) => u.alive)
		.sort((a, b) => b.speed - a.speed)
		.map((u) => u.id);
	const index = turnOrder.indexOf(unit.id);
	if (index === -1) return null;
	const beforeAllies = turnOrder
		.slice(0, index)
		.filter((id) => state.units.get(id)?.team === unit.team).length;
	const beforeEnemies = turnOrder
		.slice(0, index)
		.filter((id) => state.units.get(id)?.team !== unit.team).length;
	if (beforeEnemies > beforeAllies + 1) {
		return 'ENGAGEMENT DISCIPLINE: Enemy acts earlier this cycle. Avoid solo dive and wait for ally follow-up windows.';
	}
	if (beforeAllies >= beforeEnemies + 1) {
		return 'ENGAGEMENT DISCIPLINE: Ally tempo advantage. Use this turn to convert coordinated pressure.';
	}
	return null;
}

function formatEnemyPredictions(state: GameState, team: Team): string | null {
	const predictions: string[] = [];
	const enemyTeam = oppositeTeam(team);

	for (const [unitId, actions] of state.enemyActionLog) {
		if (!unitId.startsWith(enemyTeam.toLowerCase() + '_')) continue;
		if (!actions.length) continue;

		const lastAction = actions[actions.length - 1];
		const transitions = state.enemyActionTransitions.get(unitId) ?? {};
		const transitionCandidates = Object.entries(transitions).filter(([key]) =>
			key.startsWith(`${lastAction}->`)
		);

		if (transitionCandidates.length) {
			const [bestTransition, bestCount] = transitionCandidates.sort((a, b) => b[1] - a[1])[0];
			const totalFromLast = transitionCandidates.reduce((sum, [, count]) => sum + count, 0);
			const predictedNext = bestTransition.slice(`${lastAction}->`.length);
			const confidence = totalFromLast > 0 ? Math.round((bestCount / totalFromLast) * 100) : 0;
			predictions.push(
				`${unitId}: after ${lastAction} → likely ${predictedNext} (${confidence}% confidence, ${bestCount}/${totalFromLast})`
			);
			continue;
		}

		if (actions.length < 2) {
			predictions.push(`${unitId}: last action was ${lastAction}`);
			continue;
		}

		const last3 = actions.slice(-3);
		const moveCount = last3.filter(a => a.startsWith('move')).length;
		const attackCount = last3.filter(a => a.startsWith('attack')).length;

		if (moveCount >= 2) predictions.push(`${unitId}: tends to MOVE (likely repositioning)`);
		else if (attackCount >= 2) predictions.push(`${unitId}: aggressive (attacks frequently)`);
		else {
			const lastAction = last3[last3.length - 1];
			predictions.push(`${unitId}: last action was ${lastAction}`);
		}
	}

	return predictions.length > 0 ? `ENEMY PATTERNS:\n${predictions.map(p => `- ${p}`).join('\n')}` : null;
}

export function logEnemyAction(unitId: string, actionDesc: string, state: GameState): void {
	const log = state.enemyActionLog.get(unitId) ?? [];
	const previousAction = log[log.length - 1];
	if (previousAction) {
		const transitionKey = `${previousAction}->${actionDesc}`;
		const transitions = state.enemyActionTransitions.get(unitId) ?? {};
		transitions[transitionKey] = (transitions[transitionKey] ?? 0) + 1;
		state.enemyActionTransitions.set(unitId, transitions);
	}
	log.push(actionDesc);
	if (log.length > 5) log.shift();
	state.enemyActionLog.set(unitId, log);
}

export function addDeathLesson(team: Team, lesson: string, state: GameState): void {
	const lessons = state.deathLessons.get(team) ?? [];
	lessons.push(lesson);
	if (lessons.length > 10) lessons.shift();
	state.deathLessons.set(team, lessons);
}

export function postTeamChat(team: Team, message: string, state: GameState): void {
	const chat = state.teamChat.get(team) ?? [];
	chat.push(message);
	if (chat.length > 15) chat.shift();
	state.teamChat.set(team, chat);
}
