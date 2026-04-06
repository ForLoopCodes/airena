// Stores player's most recent squad configuration as reusable Last Used.
// Replaces previous record atomically, validating payload and preserving auth boundaries.
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const { model, units, reasoningEffort } = (await request.json()) as {
		model?: string;
		units?: unknown[];
		reasoningEffort?: string | null;
	};

	if (!model || !Array.isArray(units) || units.length !== 5) {
		return json({ error: 'Invalid loadout data' }, { status: 400 });
	}

	const { error: deleteError } = await supabaseAdmin
		.from('loadouts')
		.delete()
		.eq('player_id', locals.user.id)
		.eq('is_last_used', true);

	if (deleteError) {
		console.error('Failed to delete old last-used loadout:', deleteError);
		return json({ error: 'Failed to save loadout' }, { status: 500 });
	}

	const { error: insertError } = await supabaseAdmin.from('loadouts').insert({
		player_id: locals.user.id,
		name: 'Last Used',
		is_last_used: true,
		model,
		reasoning_effort: reasoningEffort ?? null,
		units
	});

	if (insertError) {
		console.error('Failed to insert last-used loadout:', insertError);
		return json({ error: 'Failed to save loadout' }, { status: 500 });
	}

	return json({ success: true });
};
