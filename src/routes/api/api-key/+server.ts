import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import { saveApiKey } from '$lib/server/apiKeyService.js';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const { data } = await supabaseAdmin
		.from('player_api_keys')
		.select('key_hint')
		.eq('player_id', locals.user.id)
		.single();

	if (!data) return json({ hasKey: false });
	return json({ hasKey: true, keyHint: data.key_hint });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const { apiKey } = await request.json();
	if (!apiKey || typeof apiKey !== 'string' || apiKey.length < 10) {
		return json({ error: 'Invalid API key' }, { status: 400 });
	}

	const keyHint = await saveApiKey(locals.user.id, apiKey);
	return json({ success: true, keyHint });
};

export const DELETE: RequestHandler = async ({ locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	await supabaseAdmin
		.from('player_api_keys')
		.delete()
		.eq('player_id', locals.user.id);

	return json({ success: true });
};
