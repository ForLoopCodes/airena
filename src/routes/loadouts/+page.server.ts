import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import type { Loadout } from '$lib/types/loadout.js';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(303, '/login');

	const { data } = await supabaseAdmin
		.from('loadouts')
		.select('*')
		.eq('player_id', locals.user.id)
		.order('is_last_used', { ascending: false })
		.order('updated_at', { ascending: false });

	const loadouts: Loadout[] = (data ?? []).map((row) => ({
		id: row.id,
		name: row.name,
		isLastUsed: row.is_last_used,
		model: row.model,
		units: row.units,
		createdAt: row.created_at,
		updatedAt: row.updated_at
	}));

	return { loadouts };
};
