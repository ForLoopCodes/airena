// Loads home route data, map seed, and authenticated player loadouts.
// Resolves pending match links, tutorial redirects, and database-backed loadouts records.
import { generateMap } from '$lib/server/engine/mapGenerator';
import { getMatch } from '$lib/server/match/matchStore';
import { supabaseAdmin } from '$lib/server/supabase.js';
import type { Loadout } from '$lib/types/loadout.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const seed = 42;
	const map = generateMap(seed);

	const spectating = url.searchParams.get('spectate') === 'true';
	const matchId = url.searchParams.get('match');
	const pendingMatch =
		matchId && getMatch(matchId)
			? { matchId, slot: url.searchParams.get('slot'), spectate: spectating }
			: null;

	let loadouts: Loadout[] = [];
	if (locals.user) {
		const { data: loadoutData } = await supabaseAdmin
			.from('loadouts')
			.select('*')
			.eq('player_id', locals.user.id)
			.order('is_last_used', { ascending: false })
			.order('updated_at', { ascending: false });

		loadouts = (loadoutData ?? []).map((row) => ({
			id: row.id,
			name: row.name,
			isLastUsed: row.is_last_used,
			model: row.model,
			units: row.units,
			createdAt: row.created_at,
			updatedAt: row.updated_at
		}));
	}

	return { map, seed, user: locals.user ?? null, pendingMatch, loadouts };
};
