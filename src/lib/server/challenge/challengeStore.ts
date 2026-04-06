// In-memory challenge state store for real-time challenge management
// Handles pending challenges, timeouts, and user connections via SSE

import { createNewMatch, joinExistingMatch } from '$lib/server/match/matchManager.js';
import { getMatch, findActiveMatchForPlayer } from '$lib/server/match/matchStore.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export type Challenge = {
	id: string;
	challengerId: string;
	challengerName: string;
	challengedId: string;
	challengedName: string;
	status: 'pending' | 'accepted' | 'declined' | 'expired';
	createdAt: number;
	expiresAt: number;
	matchId: string | null;
};

export type ChallengeEvent =
	| { type: 'challenge_received'; challenge: Challenge }
	| { type: 'challenge_accepted'; challengeId: string; matchId: string }
	| { type: 'challenge_declined'; challengeId: string }
	| { type: 'challenge_expired'; challengeId: string }
	| { type: 'challenge_cancelled'; challengeId: string };

type UserConnection = {
	userId: string;
	controller: ReadableStreamDefaultController<string>;
	connectedAt: number;
};

const challenges = new Map<string, Challenge>();
const userConnections = new Map<string, Set<UserConnection>>();
const CHALLENGE_TTL_MS = 60_000;

function generateId(): string {
	const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
	let id = '';
	for (let i = 0; i < 12; i++) id += chars[Math.floor(Math.random() * chars.length)];
	return id;
}

function sendToUser(userId: string, event: ChallengeEvent): void {
	const connections = userConnections.get(userId);
	if (!connections) return;

	const message = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
	for (const conn of connections) {
		try {
			conn.controller.enqueue(message);
		} catch {
			connections.delete(conn);
		}
	}
}

export function addUserConnection(
	userId: string,
	controller: ReadableStreamDefaultController<string>
): UserConnection {
	let conns = userConnections.get(userId);
	if (!conns) {
		conns = new Set();
		userConnections.set(userId, conns);
	}

	const conn: UserConnection = { userId, controller, connectedAt: Date.now() };
	conns.add(conn);
	return conn;
}

export function removeUserConnection(userId: string, conn: UserConnection): void {
	const conns = userConnections.get(userId);
	if (conns) {
		conns.delete(conn);
		if (conns.size === 0) userConnections.delete(userId);
	}
}

export async function createChallenge(
	challengerId: string,
	challengerName: string,
	challengedId: string,
	challengedName: string
): Promise<Challenge> {
	if (challengerId === challengedId) throw new Error('Cannot challenge yourself');

	for (const ch of challenges.values()) {
		if (
			ch.status === 'pending' &&
			ch.challengerId === challengerId &&
			ch.challengedId === challengedId
		) {
			throw new Error('Challenge already pending');
		}
	}

	const now = Date.now();
	const challenge: Challenge = {
		id: generateId(),
		challengerId,
		challengerName,
		challengedId,
		challengedName,
		status: 'pending',
		createdAt: now,
		expiresAt: now + CHALLENGE_TTL_MS,
		matchId: null
	};

	challenges.set(challenge.id, challenge);

	sendToUser(challengedId, { type: 'challenge_received', challenge });

	setTimeout(() => {
		const ch = challenges.get(challenge.id);
		if (ch && ch.status === 'pending') {
			ch.status = 'expired';
			sendToUser(ch.challengerId, { type: 'challenge_expired', challengeId: ch.id });
			sendToUser(ch.challengedId, { type: 'challenge_expired', challengeId: ch.id });
			challenges.delete(ch.id);
		}
	}, CHALLENGE_TTL_MS);

	return challenge;
}

export async function acceptChallenge(userId: string, challengeId: string): Promise<string> {
	const challenge = challenges.get(challengeId);
	if (!challenge) throw new Error('Challenge not found');
	if (challenge.challengedId !== userId) throw new Error('Not authorized');
	if (challenge.status !== 'pending') throw new Error('Challenge no longer pending');

	const challengerActive = findActiveMatchForPlayer(challenge.challengerId);
	if (challengerActive) throw new Error('Challenger is already in an active match');
	const challengedActive = findActiveMatchForPlayer(userId);
	if (challengedActive) throw new Error('You are already in an active match');

	const matchId = createNewMatch(challenge.challengerId, challenge.challengerName);
	const joinResult = joinExistingMatch(matchId, userId, challenge.challengedName);
	if (!joinResult.success) throw new Error(joinResult.error ?? 'Failed to join match');

	const createdMatch = getMatch(matchId);
	const matchSeed = createdMatch?.matchSeed ?? Math.floor(Math.random() * 2147483647);

	await supabaseAdmin.from('matches').insert({
		id: matchId,
		player_a_id: challenge.challengerId,
		player_b_id: userId,
		status: 'lobby',
		match_seed: matchSeed,
		is_moneymatch: false,
		created_at: new Date().toISOString()
	});

	challenge.status = 'accepted';
	challenge.matchId = matchId;

	sendToUser(challenge.challengerId, { type: 'challenge_accepted', challengeId, matchId });
	sendToUser(challenge.challengedId, { type: 'challenge_accepted', challengeId, matchId });

	challenges.delete(challengeId);
	return matchId;
}

export function declineChallenge(userId: string, challengeId: string): void {
	const challenge = challenges.get(challengeId);
	if (!challenge) throw new Error('Challenge not found');
	if (challenge.challengedId !== userId) throw new Error('Not authorized');
	if (challenge.status !== 'pending') throw new Error('Challenge no longer pending');

	challenge.status = 'declined';
	sendToUser(challenge.challengerId, { type: 'challenge_declined', challengeId });

	challenges.delete(challengeId);
}

export function cancelChallenge(userId: string, challengeId: string): void {
	const challenge = challenges.get(challengeId);
	if (!challenge) throw new Error('Challenge not found');
	if (challenge.challengerId !== userId) throw new Error('Not authorized');
	if (challenge.status !== 'pending') throw new Error('Challenge no longer pending');

	sendToUser(challenge.challengedId, { type: 'challenge_cancelled', challengeId });
	challenges.delete(challengeId);
}

export function getPendingChallenges(userId: string): Challenge[] {
	const result: Challenge[] = [];
	for (const ch of challenges.values()) {
		if (ch.status === 'pending' && (ch.challengerId === userId || ch.challengedId === userId)) {
			result.push(ch);
		}
	}
	return result;
}

export function getChallenge(challengeId: string): Challenge | undefined {
	return challenges.get(challengeId);
}
