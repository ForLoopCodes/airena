// Match page server-side load: determines user role, permissions, and game context.
// Provides data for landing page (non-participants) or full game UI (participants).

import { error } from '@sveltejs/kit';
import { getMatch } from '$lib/server/match/matchStore';
import { generateMap } from '$lib/server/engine/mapGenerator';
import { supabaseAdmin } from '$lib/server/supabase';
import type { Loadout } from '$lib/types/loadout';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const match = getMatch(params.id);
	if (!match) error(404, 'Match not found');

	const user = locals.user;
	const userId = user?.id ?? null;

	const isPlayerA = match.playerA?.id === userId;
	const isPlayerB = match.playerB?.id === userId;
	const isParticipant = isPlayerA || isPlayerB;
	const playerSlot = isPlayerA ? 'A' : isPlayerB ? 'B' : null;

	const isLobby = match.phase === 'lobby';
	const isFull = match.playerB !== null;
	const canJoin = isLobby && !isFull && !isParticipant;
	const canSpectate = !isParticipant && (isFull || match.phase === 'running');

	const seed = match.matchSeed ?? 42;
	const map = generateMap(seed);

	let loadouts: Loadout[] = [];
	if (user && isParticipant) {
		const { data: loadoutData } = await supabaseAdmin
			.from('loadouts')
			.select('*')
			.eq('player_id', user.id)
			.order('is_last_used', { ascending: false })
			.order('updated_at', { ascending: false });

		loadouts = (loadoutData ?? []).map((row) => ({
			id: row.id,
			name: row.name,
			isLastUsed: row.is_last_used,
			model: row.model,
			units: row.units,
			reasoningEffort: row.reasoning_effort ?? undefined,
			createdAt: row.created_at,
			updatedAt: row.updated_at
		}));
	}

	return {
		matchInfo: {
			matchId: match.matchId,
			phase: match.phase,
			hostName: match.playerA?.displayName ?? 'Unknown',
			isFull
		},
		map,
		seed,
		user: user ?? null,
		canJoin,
		canSpectate,
		isParticipant,
		playerSlot,
		loadouts
	};
};
