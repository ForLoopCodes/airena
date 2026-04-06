import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Keypair } from '@solana/web3.js';

// ── Test fixtures ──────────────────────────────────────────────
const escrowKeypair = Keypair.generate();
const validWallet = Keypair.generate().publicKey.toBase58();

// ── Mocks ──────────────────────────────────────────────────────

const mockCreateNewMoneymatch = vi.fn();
const mockJoinExistingMatch = vi.fn();
const mockBroadcastDepositVerified = vi.fn();

vi.mock('$lib/server/match/matchManager.js', () => ({
	createNewMoneymatch: (...args: unknown[]) => mockCreateNewMoneymatch(...args),
	joinExistingMatch: (...args: unknown[]) => mockJoinExistingMatch(...args),
	broadcastDepositVerified: (...args: unknown[]) => mockBroadcastDepositVerified(...args)
}));

const mockGetMatch = vi.fn();
const mockListMatches = vi.fn();

vi.mock('$lib/server/match/matchStore.js', () => ({
	getMatch: (...args: unknown[]) => mockGetMatch(...args),
	listMatches: () => mockListMatches()
}));

vi.mock('$lib/server/solana/config.js', () => ({
	getEscrowPublicKey: () => escrowKeypair.publicKey,
	solToLamports: (sol: number) => BigInt(Math.round(sol * 1_000_000_000)),
	lamportsToSol: (lamports: number | bigint) => Number(lamports) / 1_000_000_000
}));

const mockSupabaseFrom = vi.fn();
vi.mock('$lib/server/supabase.js', () => ({
	supabaseAdmin: {
		from: (...args: unknown[]) => mockSupabaseFrom(...args)
	}
}));

const mockVerifyDeposit = vi.fn();
vi.mock('$lib/server/solana/escrow.js', () => ({
	verifyDeposit: (...args: unknown[]) => mockVerifyDeposit(...args)
}));

// Import route handlers after mocks
import { POST as createPost, GET as listGet } from './+server.js';
import { POST as joinPost } from './[id]/join/+server.js';
import { POST as depositPost } from './[id]/deposit/+server.js';

// ── Helpers ────────────────────────────────────────────────────

function makeChainableSupabase() {
	const chain = {
		insert: vi.fn().mockResolvedValue({ error: null }),
		update: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })) })),
		upsert: vi.fn().mockResolvedValue({ error: null }),
		select: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }))
	};
	mockSupabaseFrom.mockReturnValue(chain);
	return chain;
}

function makeRequest(body: Record<string, unknown>): Request {
	return new Request('http://localhost', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
}

function makeLocals(user: { id: string } | null = { id: 'user-1' }) {
	return { user } as { user: { id: string } | null };
}

beforeEach(() => {
	vi.clearAllMocks();
	makeChainableSupabase();
});

// ── POST /api/moneymatch (Create) ──────────────────────────────

describe('POST /api/moneymatch (Create)', () => {
	it('returns 401 if not authenticated', async () => {
		const res = await createPost({
			request: makeRequest({ displayName: 'Alice', betAmountSol: 1, walletAddress: validWallet }),
			locals: makeLocals(null)
		} as Parameters<typeof createPost>[0]);

		expect(res.status).toBe(401);
		const body = await res.json();
		expect(body.error).toBe('Unauthorized');
	});

	it('returns 400 for missing displayName', async () => {
		const res = await createPost({
			request: makeRequest({ betAmountSol: 1, walletAddress: validWallet }),
			locals: makeLocals()
		} as Parameters<typeof createPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toContain('displayName');
	});

	it('returns 400 for bet < 0.01', async () => {
		const res = await createPost({
			request: makeRequest({ displayName: 'Alice', betAmountSol: 0.001, walletAddress: validWallet }),
			locals: makeLocals()
		} as Parameters<typeof createPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toContain('0.01');
	});

	it('returns 400 for bet > 100', async () => {
		const res = await createPost({
			request: makeRequest({ displayName: 'Alice', betAmountSol: 200, walletAddress: validWallet }),
			locals: makeLocals()
		} as Parameters<typeof createPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toContain('100');
	});

	it('returns 400 for invalid wallet address', async () => {
		const res = await createPost({
			request: makeRequest({ displayName: 'Alice', betAmountSol: 1, walletAddress: 'not-a-wallet' }),
			locals: makeLocals()
		} as Parameters<typeof createPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toContain('wallet');
	});

	it('returns matchId and escrowAddress on success', async () => {
		mockCreateNewMoneymatch.mockReturnValue('abcd1234');

		const res = await createPost({
			request: makeRequest({ displayName: 'Alice', betAmountSol: 1, walletAddress: validWallet }),
			locals: makeLocals()
		} as Parameters<typeof createPost>[0]);

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.matchId).toBe('abcd1234');
		expect(body.escrowAddress).toBe(escrowKeypair.publicKey.toBase58());
	});

	it('creates DB records on success', async () => {
		const chain = makeChainableSupabase();
		mockCreateNewMoneymatch.mockReturnValue('abcd1234');

		await createPost({
			request: makeRequest({ displayName: 'Alice', betAmountSol: 1, walletAddress: validWallet }),
			locals: makeLocals()
		} as Parameters<typeof createPost>[0]);

		// Should call from('matches').insert, from('moneymatch_transactions').insert, from('player_wallets').upsert
		const fromCalls = mockSupabaseFrom.mock.calls.map((c: unknown[]) => c[0]);
		expect(fromCalls).toContain('matches');
		expect(fromCalls).toContain('moneymatch_transactions');
		expect(fromCalls).toContain('player_wallets');
	});
});

// ── GET /api/moneymatch (List) ─────────────────────────────────

describe('GET /api/moneymatch (List)', () => {
	it('returns empty array when no matches', async () => {
		mockListMatches.mockReturnValue([]);

		const res = await listGet({} as Parameters<typeof listGet>[0]);

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.matches).toEqual([]);
	});

	it('filters out non-moneymatch and non-lobby', async () => {
		mockListMatches.mockReturnValue([
			{ isMoneymatch: true, phase: 'lobby', matchId: 'mm-1', betAmountLamports: 100_000_000n, playerA: { displayName: 'Alice' }, playerB: null, createdAt: Date.now(), escrowStatus: 'awaiting_deposits' },
			{ isMoneymatch: false, phase: 'lobby', matchId: 'reg-1' }, // Not a moneymatch
			{ isMoneymatch: true, phase: 'running', matchId: 'mm-2' } // Not in lobby
		]);

		const res = await listGet({} as Parameters<typeof listGet>[0]);
		const body = await res.json();
		expect(body.matches).toHaveLength(1);
		expect(body.matches[0].matchId).toBe('mm-1');
	});

	it('returns correct shape per match', async () => {
		mockListMatches.mockReturnValue([
			{
				isMoneymatch: true,
				phase: 'lobby',
				matchId: 'mm-1',
				betAmountLamports: 1_000_000_000n,
				playerA: { displayName: 'Alice' },
				playerB: null,
				createdAt: Date.now(),
				escrowStatus: 'awaiting_deposits'
			}
		]);

		const res = await listGet({} as Parameters<typeof listGet>[0]);
		const body = await res.json();
		const match = body.matches[0];

		expect(match).toHaveProperty('matchId', 'mm-1');
		expect(match).toHaveProperty('betAmountSol', 1);
		expect(match).toHaveProperty('betAmountLamports', 1_000_000_000);
		expect(match).toHaveProperty('creatorDisplayName', 'Alice');
		expect(match).toHaveProperty('hasOpponent', false);
		expect(match).toHaveProperty('escrowStatus', 'awaiting_deposits');
		expect(match).toHaveProperty('createdAt');
	});
});

// ── POST /api/moneymatch/[id]/join ─────────────────────────────

describe('POST /api/moneymatch/[id]/join', () => {
	it('returns 401 if not authenticated', async () => {
		const res = await joinPost({
			params: { id: 'match-1' },
			request: makeRequest({ displayName: 'Bob', walletAddress: validWallet }),
			locals: makeLocals(null)
		} as unknown as Parameters<typeof joinPost>[0]);

		expect(res.status).toBe(401);
	});

	it('returns 404 if match not found', async () => {
		mockGetMatch.mockReturnValue(undefined);

		const res = await joinPost({
			params: { id: 'nonexistent' },
			request: makeRequest({ displayName: 'Bob', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof joinPost>[0]);

		expect(res.status).toBe(404);
	});

	it('returns 400 if not a moneymatch', async () => {
		mockGetMatch.mockReturnValue({ isMoneymatch: false });

		const res = await joinPost({
			params: { id: 'match-1' },
			request: makeRequest({ displayName: 'Bob', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof joinPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toBe('Not a moneymatch');
	});

	it('returns 400 if join fails (match full)', async () => {
		mockGetMatch.mockReturnValue({
			isMoneymatch: true,
			betAmountLamports: 100_000_000n,
			deposits: { playerB: { walletAddress: null } }
		});
		mockJoinExistingMatch.mockReturnValue({ success: false, error: 'Cannot join match' });

		const res = await joinPost({
			params: { id: 'match-1' },
			request: makeRequest({ displayName: 'Bob', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof joinPost>[0]);

		expect(res.status).toBe(400);
	});

	it('returns escrowAddress and betAmountLamports on success', async () => {
		mockGetMatch.mockReturnValue({
			isMoneymatch: true,
			betAmountLamports: 100_000_000n,
			deposits: { playerB: { walletAddress: null } }
		});
		mockJoinExistingMatch.mockReturnValue({ success: true });

		const res = await joinPost({
			params: { id: 'match-1' },
			request: makeRequest({ displayName: 'Bob', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof joinPost>[0]);

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.success).toBe(true);
		expect(body.escrowAddress).toBe(escrowKeypair.publicKey.toBase58());
		expect(body.betAmountLamports).toBe(100_000_000);
	});
});

// ── POST /api/moneymatch/[id]/deposit ──────────────────────────

describe('POST /api/moneymatch/[id]/deposit', () => {
	function makeMoneyMatch(overrides: Record<string, unknown> = {}) {
		return {
			isMoneymatch: true,
			betAmountLamports: 100_000_000n,
			escrowStatus: 'awaiting_deposits',
			playerA: { id: 'user-1' },
			playerB: { id: 'user-2' },
			deposits: {
				playerA: { verified: false, txSignature: null, walletAddress: validWallet },
				playerB: { verified: false, txSignature: null, walletAddress: null }
			},
			...overrides
		};
	}

	it('returns 401 if not authenticated', async () => {
		const res = await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'sig', walletAddress: validWallet }),
			locals: makeLocals(null)
		} as unknown as Parameters<typeof depositPost>[0]);

		expect(res.status).toBe(401);
	});

	it('returns 400 if escrowStatus !== awaiting_deposits', async () => {
		mockGetMatch.mockReturnValue(makeMoneyMatch({ escrowStatus: 'funded' }));

		const res = await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'sig', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof depositPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toContain('already');
	});

	it('returns 400 if deposit already verified', async () => {
		mockGetMatch.mockReturnValue(
			makeMoneyMatch({
				deposits: {
					playerA: { verified: true, txSignature: 'old-sig', walletAddress: validWallet },
					playerB: { verified: false, txSignature: null, walletAddress: null }
				}
			})
		);

		const res = await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'new-sig', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof depositPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toContain('already verified');
	});

	it('returns 403 if user not a participant', async () => {
		mockGetMatch.mockReturnValue(
			makeMoneyMatch({
				playerA: { id: 'other-user-1' },
				playerB: { id: 'other-user-2' }
			})
		);

		const res = await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'sig', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof depositPost>[0]);

		expect(res.status).toBe(403);
	});

	it('returns verified: true on success', async () => {
		const match = makeMoneyMatch();
		mockGetMatch.mockReturnValue(match);
		mockVerifyDeposit.mockResolvedValue({ verified: true });

		const res = await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'sig-ok', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof depositPost>[0]);

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.verified).toBe(true);
	});

	it('updates escrowStatus to funded when both verified', async () => {
		const match = makeMoneyMatch({
			deposits: {
				playerA: { verified: true, txSignature: 'sig-a', walletAddress: validWallet },
				playerB: { verified: false, txSignature: null, walletAddress: validWallet }
			},
			playerB: { id: 'user-1' } // Make user-1 playerB so deposit is for B
		});
		// Adjust so user-1 is playerB
		match.playerA = { id: 'other-user' };
		mockGetMatch.mockReturnValue(match);
		mockVerifyDeposit.mockResolvedValue({ verified: true });

		const res = await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'sig-b', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof depositPost>[0]);

		const body = await res.json();
		expect(body.escrowStatus).toBe('funded');
	});

	it('broadcasts lobbyDepositVerified', async () => {
		const match = makeMoneyMatch();
		mockGetMatch.mockReturnValue(match);
		mockVerifyDeposit.mockResolvedValue({ verified: true });

		await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'sig-broadcast', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof depositPost>[0]);

		expect(mockBroadcastDepositVerified).toHaveBeenCalledWith(
			'match-1',
			'A',
			expect.any(String),
			'sig-broadcast'
		);
	});

	it('returns 400 if verification fails', async () => {
		mockGetMatch.mockReturnValue(makeMoneyMatch());
		mockVerifyDeposit.mockResolvedValue({ verified: false, error: 'Bad tx' });

		const res = await depositPost({
			params: { id: 'match-1' },
			request: makeRequest({ txSignature: 'bad-sig', walletAddress: validWallet }),
			locals: makeLocals()
		} as unknown as Parameters<typeof depositPost>[0]);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error).toBe('Bad tx');
	});
});
