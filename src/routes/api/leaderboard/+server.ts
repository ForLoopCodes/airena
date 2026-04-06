import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

type RatingRow = {
	player_id: string;
	rating: number;
	rd: number;
	ranked_wins: number;
	ranked_losses: number;
	ranked_draws: number;
};

const MIN_GAMES = 1; // minimum ranked games to appear on leaderboard

export const GET: RequestHandler = async ({ url }) => {
	const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '50', 10), 100);

	// Fetch all players with ranked games, sorted by rating
	const { data: ratings, error } = await supabaseAdmin
		.from('player_ratings')
		.select('player_id,rating,rd,ranked_wins,ranked_losses,ranked_draws')
		.order('rating', { ascending: false })
		.limit(limit * 2); // over-fetch to filter

	if (error) {
		return json({ error: 'Failed to fetch leaderboard' }, { status: 500 });
	}

	// Filter to players with enough games
	const qualified = ((ratings ?? []) as RatingRow[]).filter(
		(r) => r.ranked_wins + r.ranked_losses + r.ranked_draws >= MIN_GAMES
	);

	if (qualified.length === 0) {
		return json({ entries: [] });
	}

	const userIds = qualified.slice(0, limit).map((r) => r.player_id);

	// Fetch wallets and display names
	const [{ data: wallets }, { data: users }] = await Promise.all([
		supabaseAdmin.from('player_wallets').select('player_id, wallet_address').in('player_id', userIds),
		supabaseAdmin.from('users').select('id, display_name').in('id', userIds)
	]);

	const walletMap = new Map<string, string>();
	for (const w of wallets ?? []) {
		walletMap.set(w.player_id, w.wallet_address);
	}

	const nameMap = new Map<string, string>();
	for (const u of (users ?? []) as Array<{ id: string; display_name: string | null }>) {
		nameMap.set(u.id, u.display_name?.trim() || u.id.slice(0, 8));
	}

	const entries = qualified.slice(0, limit).map((r, i) => ({
		rank: i + 1,
		displayName: nameMap.get(r.player_id) ?? r.player_id.slice(0, 8),
		walletAddress: walletMap.get(r.player_id) ?? '',
		rating: r.rating,
		rankedWins: r.ranked_wins,
		rankedLosses: r.ranked_losses
	}));

	return json({ entries });
};
