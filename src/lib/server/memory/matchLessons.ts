// Generates and persists cross-game lessons from match outcomes
// Singleton memory store survives between matches within server session
import type { GameState, Team } from '$lib/types/game.js';
import { oppositeTeam, euclideanDistance, MAX_ROUNDS } from '$lib/types/game.js';
import type { UnitDeathEvent } from '$lib/types/protocol.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

const MAX_LESSONS_PER_TEAM = 20;
const teamLessonStore = new Map<string, string[]>();

export function loadCrossGameLessons(teamKey: string): string[] {
	return teamLessonStore.get(teamKey) ?? [];
}

export async function loadCrossGameLessonsPersistent(teamKey: string): Promise<string[]> {
	const cached = teamLessonStore.get(teamKey);
	if (cached?.length) return cached;
	const { data, error } = await supabaseAdmin
		.from('team_strategy_lessons')
		.select('lesson')
		.eq('team_key', teamKey)
		.order('created_at', { ascending: false })
		.limit(MAX_LESSONS_PER_TEAM);
	if (error) {
		console.error('Failed to load persistent cross-game lessons:', error);
		return [];
	}
	const lessons = (data ?? []).map((row) => row.lesson).reverse();
	teamLessonStore.set(teamKey, lessons);
	return lessons;
}

export function generateMatchLessons(state: GameState, team: Team): string[] {
	const lessons: string[] = [];
	const enemyTeam = oppositeTeam(team);
	const won = state.winner === team;
	const drawn = state.winner === 'draw';

	const aliveAllies = [...state.units.values()].filter(u => u.team === team && u.alive);
	const deadAllies = [...state.units.values()].filter(u => u.team === team && !u.alive);

	if (won) {
		if (state.round <= Math.ceil(MAX_ROUNDS * 0.5))
			lessons.push(`Early win in R${state.round} — aggressive strategy worked.`);
		else
			lessons.push(`Late win in R${state.round} — patience paid off, consider earlier aggression.`);

		if (aliveAllies.length >= 4)
			lessons.push('Won with minimal casualties — team coordination was strong.');
	} else if (!drawn) {
		if (deadAllies.length >= 4)
			lessons.push('Most units died — team was too spread out or engaged too early.');
		if (state.towers[team].hp <= 0)
			lessons.push('Tower destroyed — needed better tower defense positioning.');
	}

	for (const dead of deadAllies) {
		const deathEvent = state.eventLog.find(
			e => e.payload.type === 'unitDeath' && (e.payload as UnitDeathEvent).unitId === dead.id
		);
		if (!deathEvent) continue;

		const killerId = (deathEvent.payload as UnitDeathEvent).killerUnitId;
		const killer = killerId ? state.units.get(killerId) : null;
		if (killer) lessons.push(`${dead.unitClass} died to ${killer.unitClass} — ${getCounterAdvice(dead.unitClass, killer.unitClass)}`);
	}

	const overextended = deadAllies.filter(d => {
		const allyDists = [...state.units.values()]
			.filter(u => u.team === team && u.id !== d.id)
			.map(u => euclideanDistance(d.position, u.position));
		return allyDists.length > 0 && Math.min(...allyDists) > 6;
	});
	if (overextended.length >= 2)
		lessons.push(`${overextended.length} units died while isolated — stay within 4-5 tiles of allies.`);

	const monk = [...state.units.values()].find(u => u.team === team && u.unitClass === 'monk');
	if (monk && !monk.alive) lessons.push('Monk died early — protect the healer, keep warrior nearby.');

	if (state.towers[enemyTeam].hp > 80 && !won)
		lessons.push('Barely damaged enemy tower — need to commit to tower push earlier.');

	return lessons.slice(0, 8);
}

function getCounterAdvice(victim: string, killer: string): string {
	const counters: Record<string, Record<string, string>> = {
		archer: { lancer: 'keep distance from lancers, stay behind warrior', warrior: 'kite warriors, maintain range' },
		monk: { lancer: 'stay behind frontline, avoid lancer pierce lines', scout: 'group with warrior for protection' },
		scout: { warrior: 'avoid melee fights, focus on recon role', archer: 'use bush cover against archers' },
		lancer: { archer: 'close distance quickly, use terrain cover', warrior: 'avoid trading with warriors head-on' },
		warrior: { archer: 'rush archers before they kite, use cover', lancer: 'bait pierce then counter-attack' }
	};
	return counters[victim]?.[killer] ?? 'adjust positioning and team coordination';
}

export function persistMatchLessons(teamKey: string, lessons: string[]): void {
	const existing = teamLessonStore.get(teamKey) ?? [];
	const merged = [...existing, ...lessons].slice(-MAX_LESSONS_PER_TEAM);
	teamLessonStore.set(teamKey, merged);
	void persistMatchLessonsPersistent(teamKey, lessons);
}

export async function persistMatchLessonsPersistent(teamKey: string, lessons: string[]): Promise<void> {
	if (!lessons.length) return;
	const { error } = await supabaseAdmin
		.from('team_strategy_lessons')
		.insert(lessons.map((lesson) => ({ team_key: teamKey, lesson })));
	if (error) {
		console.error('Failed to persist cross-game lessons:', error);
	}
}

export function getTeamKey(state: GameState, team: Team): string {
	return `${state.teams[team].playerId}_${team}`;
}
