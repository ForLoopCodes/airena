// Loads player ratings from DB, computes Glicko-2 updates, and persists results.

import { supabaseAdmin } from '../supabase.js';
import { computeNewRatings, inflateRd, INITIAL_RATING, type Glicko2Rating } from './glicko2.js';

type DbRatingRow = {
	player_id: string;
	rating: number;
	rd: number;
	volatility: number;
	ranked_wins: number;
	ranked_losses: number;
	ranked_draws: number;
	last_rated_match_at: string | null;
};

const RATING_COLUMNS =
	'player_id,rating,rd,volatility,ranked_wins,ranked_losses,ranked_draws,last_rated_match_at';

async function loadRatingRow(playerId: string): Promise<DbRatingRow> {
	const { data } = await supabaseAdmin
		.from('player_ratings')
		.select(RATING_COLUMNS)
		.eq('player_id', playerId)
		.single();

	if (data) return data as DbRatingRow;

	// Create default rating row
	const defaults: DbRatingRow = {
		player_id: playerId,
		rating: INITIAL_RATING.rating,
		rd: Number(INITIAL_RATING.rd),
		volatility: Number(INITIAL_RATING.volatility),
		ranked_wins: 0,
		ranked_losses: 0,
		ranked_draws: 0,
		last_rated_match_at: null
	};

	await supabaseAdmin.from('player_ratings').upsert(
		{
			player_id: playerId,
			rating: defaults.rating,
			rd: defaults.rd,
			volatility: defaults.volatility,
			wins: 0,
			losses: 0,
			draws: 0,
			ranked_wins: 0,
			ranked_losses: 0,
			ranked_draws: 0
		},
		{ onConflict: 'player_id' }
	);

	return defaults;
}

export async function loadOrCreateRating(playerId: string): Promise<Glicko2Rating> {
	const row = await loadRatingRow(playerId);
	let rating: Glicko2Rating = {
		rating: row.rating,
		rd: Number(row.rd),
		volatility: Number(row.volatility)
	};
	// Apply RD inflation for time since last game
	if (row.last_rated_match_at) {
		const daysSince =
			(Date.now() - new Date(row.last_rated_match_at).getTime()) / (1000 * 60 * 60 * 24);
		rating = inflateRd(rating, daysSince);
	}
	return rating;
}

export async function updateRatingsForMatch(
	matchId: string,
	playerAId: string,
	playerBId: string,
	outcome: 'A' | 'B' | 'draw'
): Promise<{ changeA: number; changeB: number }> {
	// Load full rows (includes counters)
	const [rowA, rowB] = await Promise.all([loadRatingRow(playerAId), loadRatingRow(playerBId)]);

	// Inflate RD for time since last game
	let ratingA: Glicko2Rating = {
		rating: rowA.rating,
		rd: Number(rowA.rd),
		volatility: Number(rowA.volatility)
	};
	let ratingB: Glicko2Rating = {
		rating: rowB.rating,
		rd: Number(rowB.rd),
		volatility: Number(rowB.volatility)
	};
	if (rowA.last_rated_match_at) {
		const days = (Date.now() - new Date(rowA.last_rated_match_at).getTime()) / 86_400_000;
		ratingA = inflateRd(ratingA, days);
	}
	if (rowB.last_rated_match_at) {
		const days = (Date.now() - new Date(rowB.last_rated_match_at).getTime()) / 86_400_000;
		ratingB = inflateRd(ratingB, days);
	}

	const { newA, newB } = computeNewRatings(ratingA, ratingB, outcome);
	const changeA = newA.rating - ratingA.rating;
	const changeB = newB.rating - ratingB.rating;
	const now = new Date().toISOString();

	// Compute new counters
	const aWins = rowA.ranked_wins + (outcome === 'A' ? 1 : 0);
	const aLosses = rowA.ranked_losses + (outcome === 'B' ? 1 : 0);
	const aDraws = rowA.ranked_draws + (outcome === 'draw' ? 1 : 0);
	const bWins = rowB.ranked_wins + (outcome === 'B' ? 1 : 0);
	const bLosses = rowB.ranked_losses + (outcome === 'A' ? 1 : 0);
	const bDraws = rowB.ranked_draws + (outcome === 'draw' ? 1 : 0);

	await Promise.all([
		supabaseAdmin
			.from('player_ratings')
			.update({
				rating: newA.rating,
				rd: newA.rd,
				volatility: newA.volatility,
				ranked_wins: aWins,
				ranked_losses: aLosses,
				ranked_draws: aDraws,
				last_rated_match_at: now,
				updated_at: now
			})
			.eq('player_id', playerAId),
		supabaseAdmin
			.from('player_ratings')
			.update({
				rating: newB.rating,
				rd: newB.rd,
				volatility: newB.volatility,
				ranked_wins: bWins,
				ranked_losses: bLosses,
				ranked_draws: bDraws,
				last_rated_match_at: now,
				updated_at: now
			})
			.eq('player_id', playerBId),
		supabaseAdmin
			.from('match_results')
			.update({ rating_change_a: changeA, rating_change_b: changeB })
			.eq('match_id', matchId)
	]);

	return { changeA, changeB };
}
