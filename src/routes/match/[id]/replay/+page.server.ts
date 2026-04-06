// Loads persisted match events from supabase for replay playback.
// Returns serialized event envelopes and match metadata to the client.

import { error } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/supabase';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const matchId = params.id;

	const [matchRes, eventsRes] = await Promise.all([
		supabaseAdmin
			.from('matches')
			.select('id,player_a_id,player_b_id,winner,win_condition,status,created_at')
			.eq('id', matchId)
			.maybeSingle(),
		supabaseAdmin
			.from('match_events')
			.select('match_id,sequence_id,event_type,payload')
			.eq('match_id', matchId)
			.order('sequence_id', { ascending: true })
	]);

	if (!matchRes.data) error(404, 'Match not found');
	if (matchRes.data.status !== 'finished') error(400, 'Match not finished yet');

	const events = (eventsRes.data ?? []).map((row) => ({
		matchId: row.match_id,
		timestamp: 0,
		sequenceId: row.sequence_id,
		payload: row.payload
	}));

	if (!events.length) error(404, 'No replay data available');

	return {
		matchId,
		match: matchRes.data,
		events
	};
};
