import { generateMap } from '$lib/server/engine/mapGenerator.js';
import { buildMonthlyLeaderboard } from '$lib/server/winners/leaderboard.js';
import { getPrizePoolBalance } from '$lib/server/solana/prizePool.js';
import { getNextPayoutTimestamp } from '$lib/server/solana/nextPayout.js';

export const load = async () => {
	const seed = 42;
	const now = new Date();
	const map = generateMap(seed);
	const [leaderboard, prizePoolLamports] = await Promise.all([
		buildMonthlyLeaderboard(now),
		getPrizePoolBalance()
	]);

	return {
		map,
		seed,
		monthLabel: leaderboard.monthLabel,
		monthlyTopWinners: leaderboard.monthlyTopWinners,
		weeklyTopWinners: leaderboard.weeklyTopWinners,
		prizePoolSol: Number(prizePoolLamports) / 1_000_000_000,
		nextPayoutIso: getNextPayoutTimestamp(now).toISOString()
	};
};
