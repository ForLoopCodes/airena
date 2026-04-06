import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { isAdminUser } from '$lib/server/admin.js';
import { runWeeklyLeaderPayouts } from '$lib/server/solana/weeklyPayouts.js';
import { env } from '$env/dynamic/private';

function cronAuthorized(request: Request): boolean {
	const token = request.headers.get('authorization')?.trim() ?? '';
	const secret = env.WEEKLY_PAYOUT_CRON_SECRET?.trim() ?? '';
	if (!secret) return false;
	return token === `Bearer ${secret}`;
}

export const POST: RequestHandler = async ({ locals, request }) => {
	const isAdmin = locals.user?.id ? await isAdminUser(locals.user.id) : false;
	if (!isAdmin && !cronAuthorized(request)) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	try {
		const result = await runWeeklyLeaderPayouts();
		return json({ success: true, result });
	} catch (error) {
		return json(
			{ error: error instanceof Error ? error.message : 'Weekly payout failed' },
			{ status: 400 }
		);
	}
};
