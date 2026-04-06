import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types.js';
import { isAdminUser } from '$lib/server/admin.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import { runWeeklyLeaderPayouts } from '$lib/server/solana/weeklyPayouts.js';
import { getPrizePoolBalance } from '$lib/server/solana/prizePool.js';

async function requireAdmin(userId: string | undefined) {
	if (!userId || !(await isAdminUser(userId))) {
		redirect(303, '/');
	}
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(303, '/login?redirect=/admin/pricing');
	await requireAdmin(locals.user.id);

	const prizePoolLamports = await getPrizePoolBalance();

	return {
		prizePoolSol: Number(prizePoolLamports) / 1_000_000_000
	};
};

export const actions: Actions = {
	runWeeklyLeaderPayout: async ({ locals }) => {
		await requireAdmin(locals.user?.id);

		try {
			const payoutResult = await runWeeklyLeaderPayouts();
			return { success: true, payoutResult };
		} catch (error) {
			return fail(400, {
				message: error instanceof Error ? error.message : 'Unable to run weekly payout'
			});
		}
	},
	promoteAdmin: async ({ request, locals }) => {
		await requireAdmin(locals.user?.id);
		const formData = await request.formData();
		const userId = String(formData.get('userId') ?? '').trim();
		if (!userId) return fail(400, { message: 'User ID is required' });

		const { error } = await supabaseAdmin.from('admin_users').upsert({
			user_id: userId,
			created_by: locals.user!.id,
			created_at: new Date().toISOString()
		});
		if (error) return fail(400, { message: error.message });
		return { success: true };
	}
};
