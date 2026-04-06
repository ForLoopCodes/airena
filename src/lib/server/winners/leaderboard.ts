import { supabaseAdmin } from '$lib/server/supabase.js';

type MatchWinnerRow = {
	player_a_id: string;
	player_b_id: string | null;
	winner: 'A' | 'B' | 'draw' | null;
	finished_at: string | null;
};

type UserNameWalletRow = {
	id: string;
	display_name: string | null;
	wallet_address: string | null;
};

type PlayerWalletRow = {
	player_id: string;
	wallet_address: string;
};

type RatingRow = {
	player_id: string;
	rating: number;
	ranked_wins: number;
	ranked_losses: number;
	last_rated_match_at: string | null;
};

type MonthContext = {
	year: number;
	monthIndex: number;
	monthKey: string;
	monthLabel: string;
	monthStartIso: string;
	nextMonthStartIso: string;
	daysInMonth: number;
};

type LeaderboardData = {
	context: MonthContext;
	monthlyWinsByUser: Map<string, number>;
	weeklyWinsByUser: Map<number, Map<string, number>>;
	nameByUserId: Map<string, string>;
	walletByUserId: Map<string, string>;
	ratingByUserId: Map<string, number>;
};

export type WinnerRow = {
	rank: number;
	userId: string;
	displayName: string;
	wins: number;
	rating: number;
};

export type WeeklyWinnersRow = {
	weekNumber: number;
	label: string;
	winners: WinnerRow[];
};

export type MonthlyLeaderboard = {
	monthKey: string;
	monthLabel: string;
	monthlyTopWinners: WinnerRow[];
	weeklyTopWinners: WeeklyWinnersRow[];
};

export type WeeklyWinnerWithWallet = WinnerRow & {
	walletAddress: string | null;
};

export type CurrentWeekLeaders = {
	monthKey: string;
	monthLabel: string;
	weekNumber: number;
	weekLabel: string;
	winners: WeeklyWinnerWithWallet[];
};

function monthContext(now: Date): MonthContext {
	const year = now.getUTCFullYear();
	const monthIndex = now.getUTCMonth();
	const monthStart = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
	const nextMonthStart = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
	const monthLabel = new Intl.DateTimeFormat('en-US', {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(now);
	return {
		year,
		monthIndex,
		monthKey: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
		monthLabel,
		monthStartIso: monthStart.toISOString(),
		nextMonthStartIso: nextMonthStart.toISOString(),
		daysInMonth: new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
	};
}

function incrementWin(map: Map<string, number>, userId: string): void {
	map.set(userId, (map.get(userId) ?? 0) + 1);
}

function fallbackName(userId: string): string {
	return `Player ${userId.slice(0, 8)}`;
}

function topThree(
	winsByUser: Map<string, number>,
	nameByUserId: Map<string, string>,
	ratingByUserId: Map<string, number>
): WinnerRow[] {
	return [...winsByUser.entries()]
		.sort((a, b) => {
			// Sort by rating first (desc), then by wins (desc), then by userId
			const ratingA = ratingByUserId.get(a[0]) ?? 1500;
			const ratingB = ratingByUserId.get(b[0]) ?? 1500;
			if (ratingB !== ratingA) return ratingB - ratingA;
			if (b[1] !== a[1]) return b[1] - a[1];
			return a[0].localeCompare(b[0]);
		})
		.slice(0, 3)
		.map(([userId, wins], index) => ({
			rank: index + 1,
			userId,
			displayName: nameByUserId.get(userId) ?? fallbackName(userId),
			wins,
			rating: ratingByUserId.get(userId) ?? 1500
		}));
}

function formatWeekLabel(
	year: number,
	monthIndex: number,
	startDay: number,
	endDay: number
): string {
	const dayFormatter = new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	});
	const start = dayFormatter.format(new Date(Date.UTC(year, monthIndex, startDay)));
	const end = dayFormatter.format(new Date(Date.UTC(year, monthIndex, endDay)));
	return `${start} - ${end}`;
}

function buildWins(matchRows: MatchWinnerRow[]): {
	monthlyWinsByUser: Map<string, number>;
	weeklyWinsByUser: Map<number, Map<string, number>>;
} {
	const monthlyWinsByUser = new Map<string, number>();
	const weeklyWinsByUser = new Map<number, Map<string, number>>();

	for (const match of matchRows) {
		if (!match.finished_at || (match.winner !== 'A' && match.winner !== 'B')) continue;
		const winnerId = match.winner === 'A' ? match.player_a_id : match.player_b_id;
		if (!winnerId) continue;

		incrementWin(monthlyWinsByUser, winnerId);

		const finishedAt = new Date(match.finished_at);
		const weekNumber = Math.floor((finishedAt.getUTCDate() - 1) / 7) + 1;
		const winsForWeek = weeklyWinsByUser.get(weekNumber) ?? new Map<string, number>();
		incrementWin(winsForWeek, winnerId);
		weeklyWinsByUser.set(weekNumber, winsForWeek);
	}

	return { monthlyWinsByUser, weeklyWinsByUser };
}

async function fetchUserMaps(userIds: string[]): Promise<{
	nameByUserId: Map<string, string>;
	walletByUserId: Map<string, string>;
}> {
	const nameByUserId = new Map<string, string>();
	const walletByUserId = new Map<string, string>();
	if (userIds.length === 0) return { nameByUserId, walletByUserId };

	const [{ data: userRows }, { data: walletRows }] = await Promise.all([
		supabaseAdmin.from('users').select('id,display_name,wallet_address').in('id', userIds),
		supabaseAdmin.from('player_wallets').select('player_id,wallet_address').in('player_id', userIds)
	]);

	for (const row of (userRows ?? []) as UserNameWalletRow[]) {
		nameByUserId.set(row.id, row.display_name?.trim() || fallbackName(row.id));
		if (row.wallet_address?.trim()) walletByUserId.set(row.id, row.wallet_address.trim());
	}

	for (const row of (walletRows ?? []) as PlayerWalletRow[]) {
		if (row.wallet_address?.trim()) walletByUserId.set(row.player_id, row.wallet_address.trim());
	}

	return { nameByUserId, walletByUserId };
}

async function fetchRatings(userIds: string[]): Promise<Map<string, number>> {
	const ratingByUserId = new Map<string, number>();
	if (userIds.length === 0) return ratingByUserId;

	const { data } = await supabaseAdmin
		.from('player_ratings')
		.select('player_id,rating')
		.in('player_id', userIds);

	for (const row of (data ?? []) as Array<{ player_id: string; rating: number }>) {
		ratingByUserId.set(row.player_id, row.rating);
	}
	return ratingByUserId;
}

async function collectLeaderboardData(now: Date): Promise<LeaderboardData> {
	const context = monthContext(now);

	// Only count ranked matches toward leaderboard
	const { data } = await supabaseAdmin
		.from('matches')
		.select('player_a_id,player_b_id,winner,finished_at')
		.eq('status', 'finished')
		.eq('match_type', 'ranked')
		.gte('finished_at', context.monthStartIso)
		.lt('finished_at', context.nextMonthStartIso)
		.in('winner', ['A', 'B']);

	const matchRows = (data ?? []) as MatchWinnerRow[];
	const { monthlyWinsByUser, weeklyWinsByUser } = buildWins(matchRows);
	const winnerIds = new Set<string>();
	for (const userId of monthlyWinsByUser.keys()) winnerIds.add(userId);
	for (const wins of weeklyWinsByUser.values()) {
		for (const userId of wins.keys()) winnerIds.add(userId);
	}

	const allIds = [...winnerIds];
	const [{ nameByUserId, walletByUserId }, ratingByUserId] = await Promise.all([
		fetchUserMaps(allIds),
		fetchRatings(allIds)
	]);

	return {
		context,
		monthlyWinsByUser,
		weeklyWinsByUser,
		nameByUserId,
		walletByUserId,
		ratingByUserId
	};
}

export async function buildMonthlyLeaderboard(now: Date): Promise<MonthlyLeaderboard> {
	const { context, monthlyWinsByUser, weeklyWinsByUser, nameByUserId, ratingByUserId } =
		await collectLeaderboardData(now);
	const totalWeeks = Math.ceil(context.daysInMonth / 7);
	const weeklyTopWinners: WeeklyWinnersRow[] = [];

	for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber += 1) {
		const startDay = (weekNumber - 1) * 7 + 1;
		const endDay = Math.min(context.daysInMonth, startDay + 6);
		weeklyTopWinners.push({
			weekNumber,
			label: formatWeekLabel(context.year, context.monthIndex, startDay, endDay),
			winners: topThree(
				weeklyWinsByUser.get(weekNumber) ?? new Map<string, number>(),
				nameByUserId,
				ratingByUserId
			)
		});
	}

	return {
		monthKey: context.monthKey,
		monthLabel: context.monthLabel,
		monthlyTopWinners: topThree(monthlyWinsByUser, nameByUserId, ratingByUserId),
		weeklyTopWinners
	};
}

export async function getCurrentWeekLeaders(now: Date): Promise<CurrentWeekLeaders> {
	const { context, weeklyWinsByUser, nameByUserId, walletByUserId, ratingByUserId } =
		await collectLeaderboardData(now);
	const weekNumber = Math.floor((now.getUTCDate() - 1) / 7) + 1;
	const startDay = (weekNumber - 1) * 7 + 1;
	const endDay = Math.min(context.daysInMonth, startDay + 6);
	const winners = topThree(
		weeklyWinsByUser.get(weekNumber) ?? new Map<string, number>(),
		nameByUserId,
		ratingByUserId
	).map((winner) => ({
		...winner,
		walletAddress: walletByUserId.get(winner.userId) ?? null
	}));

	return {
		monthKey: context.monthKey,
		monthLabel: context.monthLabel,
		weekNumber,
		weekLabel: formatWeekLabel(context.year, context.monthIndex, startDay, endDay),
		winners
	};
}
