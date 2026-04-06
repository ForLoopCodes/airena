import { supabaseAdmin } from '../supabase.js';

export async function getPrizePoolBalance(): Promise<bigint> {
	const { data } = await supabaseAdmin
		.from('prize_pool_balance')
		.select('balance_lamports')
		.eq('id', 1)
		.single();
	return BigInt(data?.balance_lamports ?? 0);
}

export async function addToPrizePool(input: {
	lamports: bigint;
	matchId: string;
	txSignature?: string;
}): Promise<void> {
	await supabaseAdmin.from('prize_pool_ledger').insert({
		amount_lamports: Number(input.lamports),
		source: 'dev_fee',
		match_id: input.matchId,
		tx_signature: input.txSignature ?? null
	});

	const { data: current } = await supabaseAdmin
		.from('prize_pool_balance')
		.select('balance_lamports')
		.eq('id', 1)
		.single();

	const currentBalance = BigInt(current?.balance_lamports ?? 0);
	await supabaseAdmin
		.from('prize_pool_balance')
		.update({
			balance_lamports: Number(currentBalance + input.lamports),
			updated_at: new Date().toISOString()
		})
		.eq('id', 1);
}

export async function drainPrizePool(): Promise<bigint> {
	const { data } = await supabaseAdmin
		.from('prize_pool_balance')
		.select('balance_lamports')
		.eq('id', 1)
		.single();

	const balance = BigInt(data?.balance_lamports ?? 0);
	if (balance <= 0n) return 0n;

	await supabaseAdmin.from('prize_pool_ledger').insert({
		amount_lamports: -Number(balance),
		source: 'weekly_payout'
	});

	await supabaseAdmin
		.from('prize_pool_balance')
		.update({
			balance_lamports: 0,
			updated_at: new Date().toISOString()
		})
		.eq('id', 1);

	return balance;
}
