// Persistent challenge system with database backing and real-time notifications
// Extends in-memory challenge store with DB persistence for reliability

import { supabaseAdmin } from '$lib/server/supabase.js';
import { createNewMatch, joinExistingMatch } from '$lib/server/match/matchManager.js';
import { getMatch, findActiveMatchForPlayer } from '$lib/server/match/matchStore.js';

export type DbChallenge = {
	id: string;
	challengerId: string;
	challengerName: string;
	challengedId: string;
	challengedName: string;
	status: 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled';
	matchId: string | null;
	betAmount: number;
	message: string | null;
	expiresAt: string;
	createdAt: string;
};

export type ChallengeNotification =
	| { type: 'challenge_received'; challenge: DbChallenge }
	| { type: 'challenge_accepted'; challengeId: string; matchId: string }
	| { type: 'challenge_declined'; challengeId: string }
	| { type: 'challenge_expired'; challengeId: string }
	| { type: 'challenge_cancelled'; challengeId: string };

type ChallengeRow = {
	id: string;
	challenger_id: string;
	challenged_id: string;
	status: string;
	match_id: string | null;
	bet_amount: number;
	message: string | null;
	expires_at: string;
	created_at: string;
	responded_at: string | null;
};

type UserRow = { id: string; display_name: string | null };
type ChallengeConnection = {
	userId: string;
	controller: ReadableStreamDefaultController<string>;
	connectedAt: number;
};

const userConnections = new Map<string, Set<ChallengeConnection>>();

function sendToUser(userId: string, event: ChallengeNotification): void {
	const conns = userConnections.get(userId);
	if (!conns) return;
	const msg = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
	for (const conn of conns) {
		try {
			conn.controller.enqueue(msg);
		} catch {
			conns.delete(conn);
		}
	}
}

async function getDisplayName(userId: string): Promise<string> {
	const { data } = await supabaseAdmin
		.from('users')
		.select('display_name')
		.eq('id', userId)
		.maybeSingle();
	return (data as UserRow | null)?.display_name?.trim() || userId.slice(0, 8);
}

async function rowToChallenge(row: ChallengeRow): Promise<DbChallenge> {
	const [challengerName, challengedName] = await Promise.all([
		getDisplayName(row.challenger_id),
		getDisplayName(row.challenged_id)
	]);
	return {
		id: row.id,
		challengerId: row.challenger_id,
		challengerName,
		challengedId: row.challenged_id,
		challengedName,
		status: row.status as DbChallenge['status'],
		matchId: row.match_id,
		betAmount: row.bet_amount,
		message: row.message,
		expiresAt: row.expires_at,
		createdAt: row.created_at
	};
}

export function addChallengeConnection(
	userId: string,
	controller: ReadableStreamDefaultController<string>
): ChallengeConnection {
	let conns = userConnections.get(userId);
	if (!conns) {
		conns = new Set();
		userConnections.set(userId, conns);
	}
	const conn: ChallengeConnection = { userId, controller, connectedAt: Date.now() };
	conns.add(conn);
	return conn;
}

export function removeChallengeConnection(userId: string, conn: ChallengeConnection): void {
	const conns = userConnections.get(userId);
	if (conns) {
		conns.delete(conn);
		if (conns.size === 0) userConnections.delete(userId);
	}
}

export async function createDbChallenge(
	challengerId: string,
	challengedId: string,
	betAmount = 0,
	message?: string
): Promise<DbChallenge> {
	if (challengerId === challengedId) throw new Error('Cannot challenge yourself');

	const { data: existing } = await supabaseAdmin
		.from('match_challenges')
		.select('id')
		.eq('challenger_id', challengerId)
		.eq('challenged_id', challengedId)
		.eq('status', 'pending')
		.gt('expires_at', new Date().toISOString())
		.maybeSingle();

	if (existing) throw new Error('Challenge already pending');

	const { data, error } = await supabaseAdmin
		.from('match_challenges')
		.insert({
			challenger_id: challengerId,
			challenged_id: challengedId,
			bet_amount: betAmount,
			message: message?.trim().slice(0, 200) || null
		})
		.select(
			'id,challenger_id,challenged_id,status,match_id,bet_amount,message,expires_at,created_at,responded_at'
		)
		.single();

	if (error) throw new Error(error.message);
	const challenge = await rowToChallenge(data as ChallengeRow);
	sendToUser(challengedId, { type: 'challenge_received', challenge });
	return challenge;
}

export async function acceptDbChallenge(userId: string, challengeId: string): Promise<string> {
	const { data, error } = await supabaseAdmin
		.from('match_challenges')
		.select(
			'id,challenger_id,challenged_id,status,match_id,bet_amount,message,expires_at,created_at,responded_at'
		)
		.eq('id', challengeId)
		.maybeSingle();

	if (error || !data) throw new Error('Challenge not found');
	const row = data as ChallengeRow;
	if (row.challenged_id !== userId) throw new Error('Not authorized');
	if (row.status !== 'pending') throw new Error('Challenge no longer pending');
	if (new Date(row.expires_at) < new Date()) throw new Error('Challenge expired');

	const challengerActive = findActiveMatchForPlayer(row.challenger_id);
	if (challengerActive) throw new Error('Challenger is already in an active match');
	const challengedActive = findActiveMatchForPlayer(userId);
	if (challengedActive) throw new Error('You are already in an active match');

	const [challengerName, challengedName] = await Promise.all([
		getDisplayName(row.challenger_id),
		getDisplayName(row.challenged_id)
	]);

	const matchId = createNewMatch(row.challenger_id, challengerName);
	const joinResult = joinExistingMatch(matchId, userId, challengedName);
	if (!joinResult.success) throw new Error(joinResult.error ?? 'Failed to join match');

	const createdMatch = getMatch(matchId);
	const matchSeed = createdMatch?.matchSeed ?? Math.floor(Math.random() * 2147483647);

	await supabaseAdmin.from('matches').insert({
		id: matchId,
		player_a_id: row.challenger_id,
		player_b_id: userId,
		status: 'lobby',
		match_seed: matchSeed,
		is_moneymatch: row.bet_amount > 0,
		bet_amount_lamports: row.bet_amount > 0 ? row.bet_amount : null,
		created_at: new Date().toISOString()
	});

	await supabaseAdmin
		.from('match_challenges')
		.update({ status: 'accepted', match_id: matchId, responded_at: new Date().toISOString() })
		.eq('id', challengeId);

	sendToUser(row.challenger_id, { type: 'challenge_accepted', challengeId, matchId });
	sendToUser(row.challenged_id, { type: 'challenge_accepted', challengeId, matchId });

	return matchId;
}

export async function declineDbChallenge(userId: string, challengeId: string): Promise<void> {
	const { data } = await supabaseAdmin
		.from('match_challenges')
		.select('challenger_id,challenged_id,status')
		.eq('id', challengeId)
		.maybeSingle();

	if (!data) throw new Error('Challenge not found');
	const row = data as { challenger_id: string; challenged_id: string; status: string };
	if (row.challenged_id !== userId) throw new Error('Not authorized');
	if (row.status !== 'pending') throw new Error('Challenge no longer pending');

	await supabaseAdmin
		.from('match_challenges')
		.update({ status: 'declined', responded_at: new Date().toISOString() })
		.eq('id', challengeId);

	sendToUser(row.challenger_id, { type: 'challenge_declined', challengeId });
}

export async function cancelDbChallenge(userId: string, challengeId: string): Promise<void> {
	const { data } = await supabaseAdmin
		.from('match_challenges')
		.select('challenger_id,challenged_id,status')
		.eq('id', challengeId)
		.maybeSingle();

	if (!data) throw new Error('Challenge not found');
	const row = data as { challenger_id: string; challenged_id: string; status: string };
	if (row.challenger_id !== userId) throw new Error('Not authorized');
	if (row.status !== 'pending') throw new Error('Challenge no longer pending');

	await supabaseAdmin
		.from('match_challenges')
		.update({ status: 'cancelled' })
		.eq('id', challengeId);
	sendToUser(row.challenged_id, { type: 'challenge_cancelled', challengeId });
}

export async function listPendingChallenges(
	userId: string
): Promise<{ incoming: DbChallenge[]; outgoing: DbChallenge[] }> {
	const { data, error } = await supabaseAdmin
		.from('match_challenges')
		.select(
			'id,challenger_id,challenged_id,status,match_id,bet_amount,message,expires_at,created_at,responded_at'
		)
		.eq('status', 'pending')
		.gt('expires_at', new Date().toISOString())
		.or(`challenger_id.eq.${userId},challenged_id.eq.${userId}`)
		.order('created_at', { ascending: false });

	if (error) throw new Error(error.message);
	const rows = (data ?? []) as ChallengeRow[];

	const challenges = await Promise.all(rows.map(rowToChallenge));
	return {
		incoming: challenges.filter((c) => c.challengedId === userId),
		outgoing: challenges.filter((c) => c.challengerId === userId)
	};
}

export async function expireOldChallenges(): Promise<number> {
	const { data } = await supabaseAdmin
		.from('match_challenges')
		.update({ status: 'expired' })
		.eq('status', 'pending')
		.lt('expires_at', new Date().toISOString())
		.select('id,challenger_id,challenged_id');

	for (const row of (data ?? []) as Array<{
		id: string;
		challenger_id: string;
		challenged_id: string;
	}>) {
		sendToUser(row.challenger_id, { type: 'challenge_expired', challengeId: row.id });
		sendToUser(row.challenged_id, { type: 'challenge_expired', challengeId: row.id });
	}

	return data?.length ?? 0;
}
