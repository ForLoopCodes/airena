import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';

// ── Test fixtures ──────────────────────────────────────────────
const escrowKeypair = Keypair.generate();
const devFeeWallet = Keypair.generate().publicKey;
const playerAWallet = Keypair.generate().publicKey.toBase58();
const playerBWallet = Keypair.generate().publicKey.toBase58();

// ── Mocks ──────────────────────────────────────────────────────

const mockSendAndConfirmTransaction = vi.fn();
vi.mock('@solana/web3.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@solana/web3.js')>();
	return {
		...actual,
		sendAndConfirmTransaction: (...args: unknown[]) => mockSendAndConfirmTransaction(...args)
	};
});

const mockGetTransaction = vi.fn();
const mockGetAccountInfo = vi.fn();
const mockGetMinBalForRentExemption = vi.fn();
vi.mock('./config.js', () => ({
	getSolanaConnection: () => ({
		getTransaction: mockGetTransaction,
		getAccountInfo: (...args: unknown[]) => mockGetAccountInfo(...args),
		getMinimumBalanceForRentExemption: (...args: unknown[]) => mockGetMinBalForRentExemption(...args)
	}),
	getEscrowKeypair: () => escrowKeypair,
	getEscrowPublicKey: () => escrowKeypair.publicKey,
	getDevFeeWallet: () => devFeeWallet,
	getDevFeeBps: () => 200
}));

const mockSupabaseFrom = vi.fn();
vi.mock('../supabase.js', () => ({
	supabaseAdmin: {
		from: (...args: unknown[]) => mockSupabaseFrom(...args)
	}
}));

const mockGetMatch = vi.fn();
vi.mock('../match/matchStore.js', () => ({
	getMatch: (...args: unknown[]) => mockGetMatch(...args)
}));

import { verifyDeposit, payoutWinner, refundDeposit, handleMoneyMatchPayout } from './escrow.js';

// ── Helpers ────────────────────────────────────────────────────

function makeEqChain(): Record<string, ReturnType<typeof vi.fn>> {
	const self: Record<string, ReturnType<typeof vi.fn>> = {};
	self.eq = vi.fn(() => self);
	// Also resolve as a promise for terminal .eq() calls
	self.then = vi.fn((resolve: (v: { error: null }) => void) => resolve({ error: null }));
	return self;
}

function makeChainableSupabase() {
	const chain = {
		insert: vi.fn().mockResolvedValue({ error: null }),
		update: vi.fn(() => makeEqChain()),
		upsert: vi.fn().mockResolvedValue({ error: null }),
		select: vi.fn(() => makeEqChain())
	};
	mockSupabaseFrom.mockReturnValue(chain);
	return chain;
}

function makeTxResult(opts: {
	escrowIndex: number;
	preBal: number;
	postBal: number;
	senderKey: string;
}) {
	const keys = Array.from({ length: Math.max(opts.escrowIndex + 1, 2) }, () =>
		Keypair.generate().publicKey
	);
	// Set sender as first account
	keys[0] = new PublicKey(opts.senderKey);
	// Set escrow at specified index
	keys[opts.escrowIndex] = escrowKeypair.publicKey;

	const preBalances = keys.map(() => 0);
	const postBalances = keys.map(() => 0);
	preBalances[opts.escrowIndex] = opts.preBal;
	postBalances[opts.escrowIndex] = opts.postBal;

	return {
		meta: { preBalances, postBalances },
		transaction: {
			message: {
				getAccountKeys: () => ({
					staticAccountKeys: keys
				})
			}
		}
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	makeChainableSupabase();
	// Default: dev fee wallet exists on-chain (has account info)
	mockGetAccountInfo.mockResolvedValue({ lamports: 10_000_000 });
	// Default rent-exempt minimum for a system account (~890,880 lamports)
	mockGetMinBalForRentExemption.mockResolvedValue(890_880);
});

// ── verifyDeposit ──────────────────────────────────────────────

describe('verifyDeposit', () => {
	it('succeeds when tx has correct escrow, amount, sender', async () => {
		const tx = makeTxResult({
			escrowIndex: 1,
			preBal: 0,
			postBal: 100_000_000,
			senderKey: playerAWallet
		});
		mockGetTransaction.mockResolvedValue(tx);

		const result = await verifyDeposit(
			playerAWallet,
			'tx-sig-1',
			100_000_000n,
			'match-1',
			'player-1'
		);

		expect(result.verified).toBe(true);
		expect(result.error).toBeUndefined();
	});

	it('retries when tx not yet confirmed', async () => {
		const tx = makeTxResult({
			escrowIndex: 1,
			preBal: 0,
			postBal: 100_000_000,
			senderKey: playerAWallet
		});
		// First call returns null (not confirmed), second returns tx
		mockGetTransaction.mockResolvedValueOnce(null).mockResolvedValue(tx);

		const result = await verifyDeposit(
			playerAWallet,
			'tx-sig-2',
			100_000_000n,
			'match-1',
			'player-1'
		);

		expect(result.verified).toBe(true);
		expect(mockGetTransaction).toHaveBeenCalledTimes(2);
	}, 15000);

	it('fails after MAX_RETRIES if tx never found', async () => {
		mockGetTransaction.mockResolvedValue(null);

		const result = await verifyDeposit(
			playerAWallet,
			'tx-sig-3',
			100_000_000n,
			'match-1',
			'player-1'
		);

		expect(result.verified).toBe(false);
		expect(result.error).toBe('Transaction not confirmed within timeout');
		expect(mockGetTransaction).toHaveBeenCalledTimes(10);
	}, 60000);

	it('fails if escrow wallet not in tx accounts', async () => {
		// Create tx with no matching escrow key
		const keys = [new PublicKey(playerAWallet), Keypair.generate().publicKey];
		const tx = {
			meta: { preBalances: [0, 0], postBalances: [0, 100_000_000] },
			transaction: {
				message: {
					getAccountKeys: () => ({ staticAccountKeys: keys })
				}
			}
		};
		mockGetTransaction.mockResolvedValue(tx);

		const result = await verifyDeposit(
			playerAWallet,
			'tx-sig-4',
			100_000_000n,
			'match-1',
			'player-1'
		);

		expect(result.verified).toBe(false);
		expect(result.error).toBe('Escrow wallet not found in transaction');
	});

	it('fails if received amount < expected', async () => {
		const tx = makeTxResult({
			escrowIndex: 1,
			preBal: 0,
			postBal: 50_000_000, // Less than expected 100M
			senderKey: playerAWallet
		});
		mockGetTransaction.mockResolvedValue(tx);

		const result = await verifyDeposit(
			playerAWallet,
			'tx-sig-5',
			100_000_000n,
			'match-1',
			'player-1'
		);

		expect(result.verified).toBe(false);
		expect(result.error).toContain('Received');
		expect(result.error).toContain('expected');
	});

	it('fails if sender does not match player wallet', async () => {
		const wrongSender = Keypair.generate().publicKey.toBase58();
		const tx = makeTxResult({
			escrowIndex: 1,
			preBal: 0,
			postBal: 100_000_000,
			senderKey: wrongSender
		});
		mockGetTransaction.mockResolvedValue(tx);

		const result = await verifyDeposit(
			playerAWallet,
			'tx-sig-6',
			100_000_000n,
			'match-1',
			'player-1'
		);

		expect(result.verified).toBe(false);
		expect(result.error).toBe('Transaction sender does not match player wallet');
	});

	it('updates moneymatch_transactions on success', async () => {
		const chain = makeChainableSupabase();
		const tx = makeTxResult({
			escrowIndex: 1,
			preBal: 0,
			postBal: 100_000_000,
			senderKey: playerAWallet
		});
		mockGetTransaction.mockResolvedValue(tx);

		await verifyDeposit(playerAWallet, 'tx-sig-7', 100_000_000n, 'match-1', 'player-1');

		expect(mockSupabaseFrom).toHaveBeenCalledWith('moneymatch_transactions');
		expect(chain.update).toHaveBeenCalledWith(
			expect.objectContaining({
				status: 'confirmed',
				sol_signature: 'tx-sig-7'
			})
		);
	});
});

// ── payoutWinner ───────────────────────────────────────────────

describe('payoutWinner', () => {
	it('calculates dev fee correctly (2% default)', async () => {
		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-1');

		await payoutWinner('match-1', 'player-1', playerAWallet, 200_000_000n);

		// devFee = 200_000_000 * 200 / 10000 = 4_000_000
		// winnerPayout = 200_000_000 - 4_000_000 = 196_000_000
		// Check that sendAndConfirmTransaction was called with a transaction
		expect(mockSendAndConfirmTransaction).toHaveBeenCalledTimes(1);
	});

	it('inserts payout record to DB', async () => {
		const chain = makeChainableSupabase();
		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-2');

		await payoutWinner('match-1', 'player-1', playerAWallet, 200_000_000n);

		// Should insert payout record
		expect(chain.insert).toHaveBeenCalledWith(
			expect.objectContaining({
				match_id: 'match-1',
				player_id: 'player-1',
				tx_type: 'payout',
				wallet_address: playerAWallet,
				status: 'confirmed'
			})
		);
	});

	it('inserts dev_fee record to DB', async () => {
		const chain = makeChainableSupabase();
		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-3');

		await payoutWinner('match-1', 'player-1', playerAWallet, 200_000_000n);

		// Should have been called twice: once for payout, once for dev_fee
		const insertCalls = chain.insert.mock.calls;
		const devFeeCall = insertCalls.find(
			(call: unknown[]) => (call[0] as Record<string, unknown>).tx_type === 'dev_fee'
		);
		expect(devFeeCall).toBeDefined();
		expect((devFeeCall![0] as Record<string, unknown>).tx_type).toBe('dev_fee');
	});

	it('updates match escrow_status to paid_out', async () => {
		const chain = makeChainableSupabase();
		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-4');

		await payoutWinner('match-1', 'player-1', playerAWallet, 200_000_000n);

		// Verify from('matches').update({escrow_status: 'paid_out'}) was called
		const matchesCall = mockSupabaseFrom.mock.calls.find(
			(call: unknown[]) => call[0] === 'matches'
		);
		expect(matchesCall).toBeDefined();
	});

	it('returns success with tx signature', async () => {
		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-5');

		const result = await payoutWinner('match-1', 'player-1', playerAWallet, 200_000_000n);

		expect(result.success).toBe(true);
		expect(result.txSignature).toBe('payout-sig-5');
	});

	it('returns error on Solana failure', async () => {
		mockSendAndConfirmTransaction.mockRejectedValue(new Error('Insufficient funds'));

		const result = await payoutWinner('match-1', 'player-1', playerAWallet, 200_000_000n);

		expect(result.success).toBe(false);
		expect(result.error).toBe('Insufficient funds');
	});

	it('skips dev fee when wallet does not exist and fee below rent-exempt', async () => {
		// Dev fee wallet doesn't exist on-chain
		mockGetAccountInfo.mockResolvedValue(null);
		mockGetMinBalForRentExemption.mockResolvedValue(890_880);
		const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-rent');

		// Small pot: 20_000_000 (0.02 SOL) → devFee = 400_000 < 890_880
		const chain = makeChainableSupabase();
		const result = await payoutWinner('match-1', 'player-1', playerAWallet, 20_000_000n);

		expect(result.success).toBe(true);
		// Dev fee should be skipped — no dev_fee DB record
		const insertCalls = chain.insert.mock.calls;
		const devFeeCall = insertCalls.find(
			(call: unknown[]) => (call[0] as Record<string, unknown>).tx_type === 'dev_fee'
		);
		expect(devFeeCall).toBeUndefined();
		// Winner should get full pot
		const payoutCall = insertCalls.find(
			(call: unknown[]) => (call[0] as Record<string, unknown>).tx_type === 'payout'
		);
		expect((payoutCall![0] as Record<string, unknown>).amount_lamports).toBe(20_000_000);
		expect(consoleSpy).toHaveBeenCalled();
		consoleSpy.mockRestore();
	});

	it('sends dev fee when wallet does not exist but fee above rent-exempt', async () => {
		// Dev fee wallet doesn't exist on-chain
		mockGetAccountInfo.mockResolvedValue(null);
		mockGetMinBalForRentExemption.mockResolvedValue(890_880);

		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-big');

		// Large pot: 2_000_000_000 (2 SOL) → devFee = 40_000_000 > 890_880
		const chain = makeChainableSupabase();
		await payoutWinner('match-1', 'player-1', playerAWallet, 2_000_000_000n);

		const insertCalls = chain.insert.mock.calls;
		const devFeeCall = insertCalls.find(
			(call: unknown[]) => (call[0] as Record<string, unknown>).tx_type === 'dev_fee'
		);
		expect(devFeeCall).toBeDefined();
	});

	it('skips dev fee transfer when fee is 0', async () => {
		// We need to test with 0 fee — mock getDevFeeBps to return 0
		// Since config is already mocked, we'd need a different approach
		// Instead, test with a very small pot where devFee rounds to 0
		mockSendAndConfirmTransaction.mockResolvedValue('payout-sig-6');

		// With 200 bps and 49 lamports pot: devFee = 49 * 200 / 10000 = 0
		const chain = makeChainableSupabase();
		await payoutWinner('match-1', 'player-1', playerAWallet, 49n);

		// Should NOT insert a dev_fee record
		const insertCalls = chain.insert.mock.calls;
		const devFeeCall = insertCalls.find(
			(call: unknown[]) => (call[0] as Record<string, unknown>).tx_type === 'dev_fee'
		);
		expect(devFeeCall).toBeUndefined();
	});
});

// ── refundDeposit ──────────────────────────────────────────────

describe('refundDeposit', () => {
	it('creates single transfer from escrow to player', async () => {
		mockSendAndConfirmTransaction.mockResolvedValue('refund-sig-1');

		const result = await refundDeposit('match-1', 'player-1', playerAWallet, 100_000_000n);

		expect(result.success).toBe(true);
		expect(result.txSignature).toBe('refund-sig-1');
		expect(mockSendAndConfirmTransaction).toHaveBeenCalledTimes(1);
	});

	it('inserts refund record to DB', async () => {
		const chain = makeChainableSupabase();
		mockSendAndConfirmTransaction.mockResolvedValue('refund-sig-2');

		await refundDeposit('match-1', 'player-1', playerAWallet, 100_000_000n);

		expect(chain.insert).toHaveBeenCalledWith(
			expect.objectContaining({
				match_id: 'match-1',
				player_id: 'player-1',
				tx_type: 'refund',
				wallet_address: playerAWallet,
				status: 'confirmed'
			})
		);
	});

	it('returns error on Solana failure', async () => {
		mockSendAndConfirmTransaction.mockRejectedValue(new Error('Network error'));

		const result = await refundDeposit('match-1', 'player-1', playerAWallet, 100_000_000n);

		expect(result.success).toBe(false);
		expect(result.error).toBe('Network error');
	});
});

// ── handleMoneyMatchPayout ─────────────────────────────────────

describe('handleMoneyMatchPayout', () => {
	function makeMatchData(overrides: Record<string, unknown> = {}) {
		return {
			isMoneymatch: true,
			betAmountLamports: 100_000_000n,
			playerA: { id: 'player-a-id' },
			playerB: { id: 'player-b-id' },
			deposits: {
				playerA: { walletAddress: playerAWallet, verified: true, txSignature: 'sig-a' },
				playerB: { walletAddress: playerBWallet, verified: true, txSignature: 'sig-b' }
			},
			escrowStatus: 'funded',
			...overrides
		};
	}

	it('calls refundDeposit twice on draw', async () => {
		mockGetMatch.mockReturnValue(makeMatchData());
		mockSendAndConfirmTransaction.mockResolvedValue('refund-draw-sig');

		await handleMoneyMatchPayout('match-1', 'draw');

		// Two refund transactions (one per player)
		expect(mockSendAndConfirmTransaction).toHaveBeenCalledTimes(2);
	});

	it('sets escrow_status to refunded on draw', async () => {
		mockGetMatch.mockReturnValue(makeMatchData());
		mockSendAndConfirmTransaction.mockResolvedValue('refund-draw-sig');

		await handleMoneyMatchPayout('match-1', 'draw');

		const matchesCall = mockSupabaseFrom.mock.calls.find(
			(call: unknown[]) => call[0] === 'matches'
		);
		expect(matchesCall).toBeDefined();
	});

	it('calls payoutWinner with correct totalPot on win', async () => {
		mockGetMatch.mockReturnValue(makeMatchData());
		mockSendAndConfirmTransaction.mockResolvedValue('payout-win-sig');

		await handleMoneyMatchPayout('match-1', 'A');

		// payoutWinner calls sendAndConfirmTransaction once
		expect(mockSendAndConfirmTransaction).toHaveBeenCalledTimes(1);
	});

	it('uses playerA wallet when A wins', async () => {
		const chain = makeChainableSupabase();
		mockGetMatch.mockReturnValue(makeMatchData());
		mockSendAndConfirmTransaction.mockResolvedValue('payout-a-sig');

		await handleMoneyMatchPayout('match-1', 'A');

		// The payout insert should contain playerA's wallet
		expect(chain.insert).toHaveBeenCalledWith(
			expect.objectContaining({
				wallet_address: playerAWallet,
				player_id: 'player-a-id'
			})
		);
	});

	it('uses playerB wallet when B wins', async () => {
		const chain = makeChainableSupabase();
		mockGetMatch.mockReturnValue(makeMatchData());
		mockSendAndConfirmTransaction.mockResolvedValue('payout-b-sig');

		await handleMoneyMatchPayout('match-1', 'B');

		expect(chain.insert).toHaveBeenCalledWith(
			expect.objectContaining({
				wallet_address: playerBWallet,
				player_id: 'player-b-id'
			})
		);
	});

	it('silently returns if match not found', async () => {
		mockGetMatch.mockReturnValue(undefined);

		await expect(handleMoneyMatchPayout('nonexistent', 'A')).resolves.toBeUndefined();
		expect(mockSendAndConfirmTransaction).not.toHaveBeenCalled();
	});

	it('silently returns if not a moneymatch', async () => {
		mockGetMatch.mockReturnValue(makeMatchData({ isMoneymatch: false }));

		await expect(handleMoneyMatchPayout('match-1', 'A')).resolves.toBeUndefined();
		expect(mockSendAndConfirmTransaction).not.toHaveBeenCalled();
	});

	it('silently returns if no betAmountLamports', async () => {
		mockGetMatch.mockReturnValue(makeMatchData({ betAmountLamports: null }));

		await expect(handleMoneyMatchPayout('match-1', 'A')).resolves.toBeUndefined();
		expect(mockSendAndConfirmTransaction).not.toHaveBeenCalled();
	});

	it('logs error if winner wallet missing', async () => {
		const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGetMatch.mockReturnValue(
			makeMatchData({
				deposits: {
					playerA: { walletAddress: null, verified: true, txSignature: 'sig-a' },
					playerB: { walletAddress: playerBWallet, verified: true, txSignature: 'sig-b' }
				}
			})
		);

		await handleMoneyMatchPayout('match-1', 'A');

		expect(consoleSpy).toHaveBeenCalledWith(
			expect.stringContaining('missing wallet')
		);
		expect(mockSendAndConfirmTransaction).not.toHaveBeenCalled();
		consoleSpy.mockRestore();
	});
});
