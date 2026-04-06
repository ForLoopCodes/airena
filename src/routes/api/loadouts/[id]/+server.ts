import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export const PUT: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = await request.json();
	const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
	if (body.name !== undefined) updates.name = body.name;
	if (body.model !== undefined) updates.model = body.model;
	if (body.units !== undefined) updates.units = body.units;
	if (body.reasoningEffort !== undefined) updates.reasoning_effort = body.reasoningEffort ?? null;

	const { data, error } = await supabaseAdmin
		.from('loadouts')
		.update(updates)
		.eq('id', params.id)
		.eq('player_id', locals.user.id)
		.select()
		.single();

	if (error || !data) return json({ error: 'Loadout not found or update failed' }, { status: 404 });

	return json({
		loadout: {
			id: data.id,
			name: data.name,
			isLastUsed: data.is_last_used,
			model: data.model,
			reasoningEffort: data.reasoning_effort ?? undefined,
			units: data.units,
			createdAt: data.created_at,
			updatedAt: data.updated_at
		}
	});
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	await supabaseAdmin
		.from('loadouts')
		.delete()
		.eq('id', params.id)
		.eq('player_id', locals.user.id);

	return json({ success: true });
};
