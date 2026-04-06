import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import { generateMap } from '$lib/server/engine/mapGenerator.js';

type MatchHistoryRow = {
	id: string;
	player_a_id: string;
	player_b_id: string | null;
	winner: 'A' | 'B' | 'draw' | null;
	win_condition: string | null;
	finished_at: string | null;
	created_at: string;
};

type MatchResultRow = {
	match_id: string;
	total_rounds: number;
	tower_a_hp: number;
	tower_b_hp: number;
	efficiency_a: number;
	efficiency_b: number;
};

export const load: PageServerLoad = async ({ locals }) => {
	const user = locals.user;
	if (!user) throw redirect(303, '/login?redirect=/profile');

	const [profileRes, walletRes, historyRes] = await Promise.all([
		supabaseAdmin
			.from('users')
			.select(
				'id,email,display_name,auth_provider,wallet_address,x_username,referral_code,referred_by_code,created_at'
			)
			.eq('id', user.id)
			.maybeSingle(),
		supabaseAdmin
			.from('player_wallets')
			.select('wallet_address,linked_at')
			.eq('player_id', user.id)
			.maybeSingle(),
		supabaseAdmin
			.from('matches')
			.select('id,player_a_id,player_b_id,winner,win_condition,finished_at,created_at')
			.eq('status', 'finished')
			.or(`player_a_id.eq.${user.id},player_b_id.eq.${user.id}`)
			.order('finished_at', { ascending: false })
			.limit(30)
	]);

	const historyRows = (historyRes.data ?? []) as MatchHistoryRow[];
	const matchIds = historyRows.map((row) => row.id);

	const [resultsRes, opponentsRes] = await Promise.all([
		matchIds.length > 0
			? supabaseAdmin
					.from('match_results')
					.select('match_id,total_rounds,tower_a_hp,tower_b_hp,efficiency_a,efficiency_b')
					.in('match_id', matchIds)
			: Promise.resolve({ data: [], error: null }),
		(() => {
			const opponentIds = [
				...new Set(
					historyRows
						.map((row) => (row.player_a_id === user.id ? row.player_b_id : row.player_a_id))
						.filter((id): id is string => !!id)
				)
			];

			if (opponentIds.length === 0) return Promise.resolve({ data: [], error: null });
			return supabaseAdmin.from('users').select('id,display_name').in('id', opponentIds);
		})()
	]);

	const resultByMatchId = new Map(
		((resultsRes.data ?? []) as MatchResultRow[]).map((row) => [row.match_id, row])
	);
	const opponentNameById = new Map(
		((opponentsRes.data ?? []) as Array<{ id: string; display_name: string | null }>).map((row) => [
			row.id,
			row.display_name?.trim() || row.id.slice(0, 8)
		])
	);

	const matchHistory = historyRows.map((row) => {
		const isPlayerA = row.player_a_id === user.id;
		const opponentId = isPlayerA ? row.player_b_id : row.player_a_id;
		const result = resultByMatchId.get(row.id);
		return {
			id: row.id,
			finishedAt: row.finished_at ?? row.created_at,
			winCondition: row.win_condition,
			winner: row.winner,
			didWin: row.winner === 'draw' ? null : row.winner === (isPlayerA ? 'A' : 'B'),
			opponentId,
			opponentName: opponentId
				? (opponentNameById.get(opponentId) ?? opponentId.slice(0, 8))
				: 'Unknown',
			totalRounds: result?.total_rounds ?? null,
			towerAHp: result?.tower_a_hp ?? null,
			towerBHp: result?.tower_b_hp ?? null,
			efficiencyA: result?.efficiency_a ?? null,
			efficiencyB: result?.efficiency_b ?? null,
			replayUrl: `/match/${row.id}/replay`
		};
	});

	return {
		profile: profileRes.data,
		wallet: walletRes.data,
		matchHistory,
		map: generateMap(42),
		seed: 42
	};
};

export const actions: Actions = {
	updateProfile: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Unauthorized' });

		const formData = await request.formData();
		const displayName = String(formData.get('displayName') ?? '').trim();
		const xUsername = String(formData.get('xUsername') ?? '').trim();

		if (!displayName) return fail(400, { message: 'Display name required' });
		const { error } = await supabaseAdmin
			.from('users')
			.update({
				display_name: displayName,
				x_username: xUsername || null,
				updated_at: new Date().toISOString()
			})
			.eq('id', locals.user.id);

		if (error) return fail(400, { message: error.message });
		return { success: true };
	},
	linkWallet: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Unauthorized' });

		const formData = await request.formData();
		const walletAddress = String(formData.get('walletAddress') ?? '').trim();
		if (!walletAddress) return fail(400, { message: 'Wallet address required' });

		const now = new Date().toISOString();
		const [walletError, profileError] = await Promise.all([
			supabaseAdmin.from('player_wallets').upsert({
				player_id: locals.user.id,
				wallet_address: walletAddress,
				linked_at: now
			}),
			supabaseAdmin
				.from('users')
				.update({ wallet_address: walletAddress, auth_provider: 'wallet', updated_at: now })
				.eq('id', locals.user.id)
		]);

		if (walletError.error) return fail(400, { message: walletError.error.message });
		if (profileError.error) return fail(400, { message: profileError.error.message });
		return { success: true };
	}
};
