// API endpoint to send a challenge to another user
// Requires target user ID and creates real-time challenge notification

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { createChallenge } from '$lib/server/challenge/challengeStore.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = await request.json();
	const targetUserId = String(body.targetUserId ?? '').trim();
	if (!targetUserId) return json({ error: 'Missing targetUserId' }, { status: 400 });

	const [challengerRes, challengedRes] = await Promise.all([
		supabaseAdmin.from('users').select('display_name').eq('id', locals.user.id).maybeSingle(),
		supabaseAdmin.from('users').select('display_name').eq('id', targetUserId).maybeSingle()
	]);

	if (challengedRes.error || !challengedRes.data)
		return json({ error: 'Target user not found' }, { status: 404 });

	const challengerName = challengerRes.data?.display_name?.trim() || locals.user.id.slice(0, 8);
	const challengedName = challengedRes.data.display_name?.trim() || targetUserId.slice(0, 8);

	try {
		const challenge = await createChallenge(
			locals.user.id,
			challengerName,
			targetUserId,
			challengedName
		);
		return json({ success: true, challengeId: challenge.id });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to create challenge' },
			{ status: 400 }
		);
	}
};
