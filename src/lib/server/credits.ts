import { supabaseAdmin } from '$lib/server/supabase.js';

const LAMPORTS_PER_CREDIT = 10_000_000;

type PricingRow = {
	model: string;
	openrouter_input_per_million: number;
	openrouter_output_per_million: number;
	credits_per_match: number;
	is_active: boolean;
};

type AffiliateConfig = {
	signupsPerCredit: number;
	rewardCredits: number;
	minimumPurchaseCredits: number;
};

export type WeeklySolRewardsConfig = {
	weekly: [number, number, number];
};

const DEFAULT_WEEKLY_SOL_REWARDS_CONFIG: WeeklySolRewardsConfig = {
	weekly: [0.2, 0.1, 0.05]
};

function getDefaultWeeklySolRewardsConfig(): WeeklySolRewardsConfig {
	return {
		weekly: [...DEFAULT_WEEKLY_SOL_REWARDS_CONFIG.weekly] as [number, number, number]
	};
}

function normalizeSolRewardSlot(value: unknown, fallback: number): number {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.max(0, Math.round(parsed * 1_000_000) / 1_000_000);
}

function normalizeWeeklySolRewardsConfig(
	value: unknown,
	fallback: WeeklySolRewardsConfig
): WeeklySolRewardsConfig {
	if (!value || typeof value !== 'object') return getDefaultWeeklySolRewardsConfig();
	const source = value as Record<string, unknown>;
	const weekly = Array.isArray(source.weekly) ? source.weekly : [];
	return {
		weekly: [
			normalizeSolRewardSlot(weekly[0], fallback.weekly[0]),
			normalizeSolRewardSlot(weekly[1], fallback.weekly[1]),
			normalizeSolRewardSlot(weekly[2], fallback.weekly[2])
		]
	};
}

export function lamportsToCredits(lamports: bigint): number {
	return Math.floor(Number(lamports) / LAMPORTS_PER_CREDIT);
}

export function creditsToLamports(credits: number): bigint {
	return BigInt(Math.max(0, Math.floor(credits)) * LAMPORTS_PER_CREDIT);
}

export async function isAdminUser(userId: string): Promise<boolean> {
	const { data } = await supabaseAdmin
		.from('admin_users')
		.select('user_id')
		.eq('user_id', userId)
		.maybeSingle();
	return !!data;
}

export async function ensureCreditAccount(userId: string): Promise<void> {
	await supabaseAdmin.rpc('ensure_user_credit_account', { p_user_id: userId });
}

export function invalidateCreditBalance(userId: string): void {
	return;
}

export async function getCreditBalance(userId: string, bypassCache = false): Promise<number> {
	void bypassCache;
	await ensureCreditAccount(userId);
	const { data, error } = await supabaseAdmin
		.from('user_credits')
		.select('balance')
		.eq('user_id', userId)
		.single();

	if (error) throw new Error(error.message);
	return Number(data.balance ?? 0);
}

export async function getCreditHistory(userId: string, limit = 50) {
	const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
	const { data, error } = await supabaseAdmin
		.from('credit_transactions')
		.select('id,delta,balance_after,tx_type,reference,metadata,created_at')
		.eq('user_id', userId)
		.order('created_at', { ascending: false })
		.limit(safeLimit);

	if (error) throw new Error(error.message);
	return data ?? [];
}

export async function getModelPricingMap(bypassCache = false): Promise<Map<string, PricingRow>> {
	void bypassCache;
	const { data, error } = await supabaseAdmin
		.from('model_pricing')
		.select(
			'model,openrouter_input_per_million,openrouter_output_per_million,credits_per_match,is_active'
		);

	if (error) throw new Error(error.message);
	const map = new Map<string, PricingRow>();
	for (const row of (data ?? []) as PricingRow[]) {
		map.set(row.model, row);
	}
	return map;
}

export function invalidateModelPricingCache(): void {
	return;
}

export async function upsertModelPricing(
	userId: string,
	input: {
		model: string;
		creditsPerMatch: number;
		openrouterInputPerMillion: number;
		openrouterOutputPerMillion: number;
		isActive: boolean;
	}
): Promise<void> {
	if (!(await isAdminUser(userId))) throw new Error('Unauthorized');

	const { error } = await supabaseAdmin.from('model_pricing').upsert({
		model: input.model,
		credits_per_match: Math.max(0, Math.floor(input.creditsPerMatch)),
		openrouter_input_per_million: Math.max(0, Number(input.openrouterInputPerMillion)),
		openrouter_output_per_million: Math.max(0, Number(input.openrouterOutputPerMillion)),
		is_active: !!input.isActive,
		updated_by: userId,
		updated_at: new Date().toISOString()
	});

	if (error) throw new Error(error.message);
	invalidateModelPricingCache();
}

export async function getAffiliateConfig(): Promise<AffiliateConfig> {
	const defaults: AffiliateConfig = {
		signupsPerCredit: 5,
		rewardCredits: 1,
		minimumPurchaseCredits: 1
	};

	const { data } = await supabaseAdmin
		.from('credit_system_config')
		.select('value')
		.eq('key', 'affiliate')
		.maybeSingle();

	if (!data?.value || typeof data.value !== 'object') return defaults;
	const raw = data.value as Record<string, unknown>;
	return {
		signupsPerCredit: Math.max(
			1,
			Math.floor(Number(raw.signupsPerCredit ?? defaults.signupsPerCredit))
		),
		rewardCredits: Math.max(1, Math.floor(Number(raw.rewardCredits ?? defaults.rewardCredits))),
		minimumPurchaseCredits: Math.max(
			1,
			Math.floor(Number(raw.minimumPurchaseCredits ?? defaults.minimumPurchaseCredits))
		)
	};
}

export async function setAffiliateConfig(userId: string, config: AffiliateConfig): Promise<void> {
	if (!(await isAdminUser(userId))) throw new Error('Unauthorized');

	const value = {
		signupsPerCredit: Math.max(1, Math.floor(config.signupsPerCredit)),
		rewardCredits: Math.max(1, Math.floor(config.rewardCredits)),
		minimumPurchaseCredits: Math.max(1, Math.floor(config.minimumPurchaseCredits))
	};

	const { error } = await supabaseAdmin.from('credit_system_config').upsert({
		key: 'affiliate',
		value,
		updated_by: userId,
		updated_at: new Date().toISOString()
	});

	if (error) throw new Error(error.message);
}

export async function getWeeklySolRewardsConfig(): Promise<WeeklySolRewardsConfig> {
	const fallback = getDefaultWeeklySolRewardsConfig();

	const { data } = await supabaseAdmin
		.from('credit_system_config')
		.select('value')
		.eq('key', 'weekly_sol_rewards')
		.maybeSingle();

	return normalizeWeeklySolRewardsConfig(data?.value, fallback);
}

export async function setWeeklySolRewardsConfig(
	userId: string,
	config: WeeklySolRewardsConfig
): Promise<void> {
	if (!(await isAdminUser(userId))) throw new Error('Unauthorized');

	const fallback = getDefaultWeeklySolRewardsConfig();
	const value = normalizeWeeklySolRewardsConfig(config, fallback);

	const { error } = await supabaseAdmin.from('credit_system_config').upsert({
		key: 'weekly_sol_rewards',
		value,
		updated_by: userId,
		updated_at: new Date().toISOString()
	});

	if (error) throw new Error(error.message);
}

export async function applyCreditDelta(input: {
	userId: string;
	delta: number;
	type:
		| 'signup_bonus'
		| 'match_charge'
		| 'purchase'
		| 'affiliate_reward'
		| 'admin_award'
		| 'admin_deduct'
		| 'admin_reset';
	reference?: string;
	metadata?: Record<string, unknown>;
	createdBy?: string;
	allowNegative?: boolean;
}): Promise<{ transactionId: string; balance: number }> {
	const { data, error } = await supabaseAdmin.rpc('apply_credit_transaction', {
		p_user_id: input.userId,
		p_delta: Math.trunc(input.delta),
		p_tx_type: input.type,
		p_reference: input.reference ?? null,
		p_metadata: input.metadata ?? {},
		p_created_by: input.createdBy ?? null,
		p_allow_negative: !!input.allowNegative
	});

	if (error) throw new Error(error.message);
	const row = Array.isArray(data) ? data[0] : null;
	if (!row) throw new Error('Missing credit transaction result');
	return {
		transactionId: String(row.transaction_id),
		balance: Number(row.new_balance)
	};
}

export async function estimateCreditsForModels(models: string[]): Promise<number> {
	if (models.length === 0) return 0;
	const pricing = await getModelPricingMap();
	const uniqueModels = [...new Set(models)];
	let total = 0;
	for (const model of uniqueModels) {
		const row = pricing.get(model);
		total += row?.is_active ? Math.max(0, Number(row.credits_per_match)) : 1;
	}
	return total;
}

export async function estimateCreditsForSquad(units: Array<{ model: string }>): Promise<number> {
	return estimateCreditsForModels(units.map((unit) => unit.model));
}

export async function assertCanAffordCredits(
	userId: string,
	requiredCredits: number
): Promise<{ ok: true } | { ok: false; balance: number; required: number }> {
	const required = Math.max(0, Math.floor(requiredCredits));
	const balance = await getCreditBalance(userId);
	if (balance < required) return { ok: false, balance, required };
	return { ok: true };
}

export async function debitMatchCredits(input: {
	userId: string;
	matchId: string;
	requiredCredits: number;
	models: string[];
}): Promise<{ transactionId: string; balance: number }> {
	return applyCreditDelta({
		userId: input.userId,
		delta: -Math.max(0, Math.floor(input.requiredCredits)),
		type: 'match_charge',
		reference: `match:${input.matchId}:${input.userId}`,
		metadata: { matchId: input.matchId, models: input.models },
		createdBy: input.userId,
		allowNegative: false
	});
}

export async function grantPurchaseCredits(input: {
	userId: string;
	credits: number;
	txSignature: string;
	walletAddress: string;
	lamports: bigint;
}): Promise<{ transactionId: string; balance: number; creditsAdded: number }> {
	const creditsAdded = Math.max(0, Math.floor(input.credits));
	if (creditsAdded <= 0) throw new Error('Purchase amount too small');

	const result = await applyCreditDelta({
		userId: input.userId,
		delta: creditsAdded,
		type: 'purchase',
		reference: `purchase:${input.txSignature}`,
		metadata: {
			txSignature: input.txSignature,
			walletAddress: input.walletAddress,
			lamports: input.lamports.toString(),
			creditsAdded
		},
		createdBy: input.userId,
		allowNegative: false
	});

	return { ...result, creditsAdded };
}

export async function resetUserCredits(
	adminUserId: string,
	targetUserId: string,
	newBalance: number
): Promise<{ transactionId: string; balance: number }> {
	if (!(await isAdminUser(adminUserId))) throw new Error('Unauthorized');
	const current = await getCreditBalance(targetUserId, true);
	const delta = Math.floor(newBalance) - current;
	return applyCreditDelta({
		userId: targetUserId,
		delta,
		type: 'admin_reset',
		reference: `admin_reset:${adminUserId}:${targetUserId}:${Date.now()}`,
		metadata: { previousBalance: current, targetBalance: Math.floor(newBalance) },
		createdBy: adminUserId,
		allowNegative: false
	});
}
