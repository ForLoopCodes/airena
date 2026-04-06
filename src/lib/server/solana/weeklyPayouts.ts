import { PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { getSolanaConnection, getEscrowKeypair } from './config.js';
import { supabaseAdmin } from '../supabase.js';
import { getCurrentWeekLeaders } from '../winners/leaderboard.js';
import { drainPrizePool } from './prizePool.js';

const POOL_SPLIT = [0.6, 0.3, 0.1] as const;

export type WeeklyWinnerPayout = {
	userId: string;
	displayName: string;
	rank: number;
	wins: number;
	walletAddress: string;
	rewardSol: number;
	rewardLamports: number;
	status: 'paid' | 'skipped_no_wallet' | 'skipped_zero_reward' | 'failed';
	txSignature: string | null;
	error: string | null;
};

export type WeeklyPayoutRunResult = {
	monthKey: string;
	monthLabel: string;
	weekNumber: number;
	weekLabel: string;
	runKey: string;
	poolLamports: number;
	processedAt: string;
	results: WeeklyWinnerPayout[];
};

type ExistingLogRow = {
	id: string;
	run_key: string;
};

type PayoutLogStatus = 'paid' | 'failed' | 'skipped';

async function insertPayoutLog(input: {
	runKey: string;
	monthKey: string;
	weekNumber: number;
	userId: string;
	rank: number;
	wins: number;
	walletAddress: string;
	rewardSol: number;
	rewardLamports: number;
	status: PayoutLogStatus;
	txSignature: string | null;
	error: string | null;
	processedAt: string;
	monthLabel: string;
	weekLabel: string;
}): Promise<string | null> {
	const { error } = await supabaseAdmin.from('weekly_reward_payouts').insert({
		run_key: input.runKey,
		month_key: input.monthKey,
		week_number: input.weekNumber,
		user_id: input.userId,
		rank: input.rank,
		wins: input.wins,
		wallet_address: input.walletAddress,
		reward_sol: input.rewardSol,
		reward_lamports: input.rewardLamports,
		status: input.status,
		tx_signature: input.txSignature,
		error: input.error,
		processed_at: input.processedAt,
		metadata: {
			monthLabel: input.monthLabel,
			weekLabel: input.weekLabel
		}
	});

	return error ? error.message : null;
}

async function hasRunAlready(runKey: string): Promise<boolean> {
	const { data } = await supabaseAdmin
		.from('weekly_reward_payouts')
		.select('id,run_key')
		.eq('run_key', runKey)
		.limit(1);

	return ((data ?? []) as ExistingLogRow[]).length > 0;
}

export async function runWeeklyLeaderPayouts(): Promise<WeeklyPayoutRunResult> {
	const now = new Date();
	const leaders = await getCurrentWeekLeaders(now);
	const runKey = `${leaders.monthKey}:week-${leaders.weekNumber}`;

	if (await hasRunAlready(runKey)) {
		throw new Error(`Weekly payout already executed for ${runKey}`);
	}

	const poolLamports = await drainPrizePool();
	const escrow = getEscrowKeypair();
	const connection = getSolanaConnection();
	const processedAt = now.toISOString();
	const results: WeeklyWinnerPayout[] = [];

	for (const winner of leaders.winners) {
		const splitPct = POOL_SPLIT[winner.rank - 1] ?? 0;
		const rewardLamportsBig = (poolLamports * BigInt(Math.round(splitPct * 1000))) / 1000n;
		const rewardLamports = Number(rewardLamportsBig);
		const rewardSol = rewardLamports / 1_000_000_000;

		if (rewardLamports <= 0) {
			const logError = await insertPayoutLog({
				runKey,
				monthKey: leaders.monthKey,
				weekNumber: leaders.weekNumber,
				userId: winner.userId,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: winner.walletAddress ?? '',
				rewardSol,
				rewardLamports,
				status: 'skipped',
				txSignature: null,
				error: 'Reward is zero',
				processedAt,
				monthLabel: leaders.monthLabel,
				weekLabel: leaders.weekLabel
			});

			results.push({
				userId: winner.userId,
				displayName: winner.displayName,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: winner.walletAddress ?? '',
				rewardSol,
				rewardLamports,
				status: 'skipped_zero_reward',
				txSignature: null,
				error: logError ? `Reward is zero. Log failed: ${logError}` : 'Reward is zero'
			});
			continue;
		}

		if (!winner.walletAddress) {
			const logError = await insertPayoutLog({
				runKey,
				monthKey: leaders.monthKey,
				weekNumber: leaders.weekNumber,
				userId: winner.userId,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: '',
				rewardSol,
				rewardLamports,
				status: 'skipped',
				txSignature: null,
				error: 'Missing wallet address',
				processedAt,
				monthLabel: leaders.monthLabel,
				weekLabel: leaders.weekLabel
			});

			results.push({
				userId: winner.userId,
				displayName: winner.displayName,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: '',
				rewardSol,
				rewardLamports,
				status: 'skipped_no_wallet',
				txSignature: null,
				error: logError
					? `Missing wallet address. Log failed: ${logError}`
					: 'Missing wallet address'
			});
			continue;
		}

		const tx = new Transaction().add(
			SystemProgram.transfer({
				fromPubkey: escrow.publicKey,
				toPubkey: new PublicKey(winner.walletAddress),
				lamports: rewardLamports
			})
		);

		try {
			const signature = await sendAndConfirmTransaction(connection, tx, [escrow]);
			const logError = await insertPayoutLog({
				runKey,
				monthKey: leaders.monthKey,
				weekNumber: leaders.weekNumber,
				userId: winner.userId,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: winner.walletAddress,
				rewardSol,
				rewardLamports,
				status: 'paid',
				txSignature: signature,
				error: null,
				processedAt,
				monthLabel: leaders.monthLabel,
				weekLabel: leaders.weekLabel
			});

			results.push({
				userId: winner.userId,
				displayName: winner.displayName,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: winner.walletAddress,
				rewardSol,
				rewardLamports,
				status: 'paid',
				txSignature: signature,
				error: logError ? `On-chain payout confirmed, but payout log failed: ${logError}` : null
			});
		} catch (error) {
			const payoutError = error instanceof Error ? error.message : 'Transfer failed';
			const logError = await insertPayoutLog({
				runKey,
				monthKey: leaders.monthKey,
				weekNumber: leaders.weekNumber,
				userId: winner.userId,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: winner.walletAddress,
				rewardSol,
				rewardLamports,
				status: 'failed',
				txSignature: null,
				error: payoutError,
				processedAt,
				monthLabel: leaders.monthLabel,
				weekLabel: leaders.weekLabel
			});

			results.push({
				userId: winner.userId,
				displayName: winner.displayName,
				rank: winner.rank,
				wins: winner.wins,
				walletAddress: winner.walletAddress,
				rewardSol,
				rewardLamports,
				status: 'failed',
				txSignature: null,
				error: logError ? `${payoutError}. Log failed: ${logError}` : payoutError
			});
		}
	}

	return {
		monthKey: leaders.monthKey,
		monthLabel: leaders.monthLabel,
		weekNumber: leaders.weekNumber,
		weekLabel: leaders.weekLabel,
		runKey,
		poolLamports: Number(poolLamports),
		processedAt,
		results
	};
}
