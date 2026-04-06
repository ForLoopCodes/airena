import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import type { Loadout } from '$lib/types/loadout.js';

const MAX_NAMED_LOADOUTS = 20;

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const { data, error } = await supabaseAdmin
		.from('loadouts')
		.select('*')
		.eq('player_id', locals.user.id)
		.order('is_last_used', { ascending: false })
		.order('updated_at', { ascending: false });

	if (error) return json({ error: 'Failed to fetch loadouts' }, { status: 500 });

	const loadouts: Loadout[] = (data ?? []).map((row) => ({
		id: row.id,
		name: row.name,
		isLastUsed: row.is_last_used,
		model: row.model,
		reasoningEffort: row.reasoning_effort ?? undefined,
		units: row.units,
		createdAt: row.created_at,
		updatedAt: row.updated_at
	}));

	return json({ loadouts });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const body = await request.json();

	if (!body.name?.trim()) return json({ error: 'Name is required' }, { status: 400 });
	if (body.name.length > 50) return json({ error: 'Name too long (max 50)' }, { status: 400 });
	if (!body.units || body.units.length !== 5) {
		return json({ error: 'Need exactly 5 units' }, { status: 400 });
	}

	const { count } = await supabaseAdmin
		.from('loadouts')
		.select('*', { count: 'exact', head: true })
		.eq('player_id', locals.user.id)
		.eq('is_last_used', false);

	if ((count ?? 0) >= MAX_NAMED_LOADOUTS) {
		return json({ error: `Maximum ${MAX_NAMED_LOADOUTS} loadouts reached` }, { status: 400 });
	}

	const { data, error } = await supabaseAdmin
		.from('loadouts')
		.insert({
			player_id: locals.user.id,
			name: body.name.trim(),
			model: body.model,
			reasoning_effort: body.reasoningEffort ?? null,
			units: body.units,
			is_last_used: false
		})
		.select()
		.single();

	if (error) {
		if (error.code === '23505') {
			return json({ error: 'A loadout with that name already exists' }, { status: 409 });
		}
		return json({ error: 'Failed to create loadout' }, { status: 500 });
	}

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
