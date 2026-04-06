import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Keypair } from '@solana/web3.js';

// ── Test fixtures ──────────────────────────────────────────────
const escrowKeypair = Keypair.generate();

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('$env/dynamic/private', () => ({
	env: {
		ESCROW_WALLET_PRIVATE_KEY: '',
		DEV_FEE_WALLET_ADDRESS: '',
		DEV_FEE_BPS: '200',
		SOLANA_NETWORK: 'devnet'
	}
}));

vi.mock('../solana/config.js', () => ({
	getEscrowPublicKey: () => escrowKeypair.publicKey,
	getSolanaConnection: () => ({}),
	getEscrowKeypair: () => escrowKeypair,
	getDevFeeWallet: () => Keypair.generate().publicKey,
	getDevFeeBps: () => 200
}));

vi.mock('../solana/escrow.js', () => ({
	handleMoneyMatchPayout: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../engine/gameEngine.js', () => ({
	runMatch: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('./connectionManager.js', () => ({
	createConnectionManager: () => ({
		addConnection: vi.fn(),
		removeConnection: vi.fn(),
		getConnections: vi.fn(() => [])
	})
}));

vi.mock('./eventBroadcaster.js', () => ({
	createEventBroadcaster: vi.fn(() => ({
		broadcast: vi.fn()
	}))
}));

// Must import after mocks
import {
	createNewMatch,
	createNewMoneymatch,
	joinExistingMatch,
	getLobbyState,
	broadcastDepositVerified,
	setPlayerReady,
	addLobbyStream,
	removeLobbyStream
} from './matchManager.js';
import { getMatch, deleteMatch } from './matchStore.js';

beforeEach(() => {
	vi.clearAllMocks();
});

// ── createNewMatch / createNewMoneymatch ───────────────────────

describe('createNewMatch', () => {
	it('returns 8-char ID', () => {
		const id = createNewMatch('player-1', 'Alice');
		expect(id).toHaveLength(8);
		expect(id).toMatch(/^[a-z0-9]{8}$/);
	});

	it('stores match in store', () => {
		const id = createNewMatch('player-1', 'Alice');
		const match = getMatch(id);
		expect(match).toBeDefined();
		expect(match?.playerA?.displayName).toBe('Alice');
		expect(match?.isMoneymatch).toBe(false);
	});
});

describe('createNewMoneymatch', () => {
	it('returns 8-char ID', () => {
		const id = createNewMoneymatch('player-1', 'Alice', 100_000_000n, 'wallet-A');
		expect(id).toHaveLength(8);
	});

	it('stores moneymatch in store', () => {
		const id = createNewMoneymatch('player-1', 'Alice', 100_000_000n, 'wallet-A');
		const match = getMatch(id);
		expect(match).toBeDefined();
		expect(match?.isMoneymatch).toBe(true);
		expect(match?.betAmountLamports).toBe(100_000_000n);
		expect(match?.deposits.playerA.walletAddress).toBe('wallet-A');
	});
});

// ── joinExistingMatch ──────────────────────────────────────────

describe('joinExistingMatch', () => {
	it('succeeds for valid join', () => {
		const id = createNewMatch('player-1', 'Alice');
		const result = joinExistingMatch(id, 'player-2', 'Bob');
		expect(result.success).toBe(true);
		expect(result.error).toBeUndefined();
	});

	it('sets playerB in match state', () => {
		const id = createNewMatch('player-1', 'Alice');
		joinExistingMatch(id, 'player-2', 'Bob');
		const match = getMatch(id);
		expect(match?.playerB?.id).toBe('player-2');
		expect(match?.playerB?.displayName).toBe('Bob');
	});

	it('fails if match not in lobby (running)', () => {
		const id = createNewMatch('player-1', 'Alice');
		const match = getMatch(id)!;
		match.phase = 'running';

		const result = joinExistingMatch(id, 'player-2', 'Bob');
		expect(result.success).toBe(false);
		expect(result.error).toBe('Cannot join match');
	});

	it('fails if playerB already set', () => {
		const id = createNewMatch('player-1', 'Alice');
		joinExistingMatch(id, 'player-2', 'Bob');

		const result = joinExistingMatch(id, 'player-3', 'Charlie');
		expect(result.success).toBe(false);
		expect(result.error).toBe('Cannot join match');
	});

	it('broadcasts lobbyPlayerJoined event', () => {
		const id = createNewMatch('player-1', 'Alice');
		const events: string[] = [];

		// Add a lobby stream to capture broadcast
		const controller = {
			enqueue: (msg: string) => events.push(msg),
			close: vi.fn()
		} as unknown as ReadableStreamDefaultController<string>;

		addLobbyStream(id, controller);
		joinExistingMatch(id, 'player-2', 'Bob');

		expect(events.length).toBeGreaterThan(0);
		const eventData = events[0];
		expect(eventData).toContain('lobbyPlayerJoined');
		expect(eventData).toContain('Bob');

		removeLobbyStream(id, controller);
	});
});

// ── getLobbyState ──────────────────────────────────────────────

describe('getLobbyState', () => {
	it('returns null for unknown match', () => {
		expect(getLobbyState('nonexistent')).toBeNull();
	});

	it('returns lobby state for regular match', () => {
		const id = createNewMatch('player-1', 'Alice');
		const state = getLobbyState(id);
		expect(state).not.toBeNull();
		expect(state?.type).toBe('lobbySync');
		expect(state?.matchId).toBe(id);
		expect(state?.phase).toBe('lobby');
		expect(state?.playerA?.displayName).toBe('Alice');
		expect(state?.playerB).toBeNull();
	});

	it('omits moneymatch field for regular match', () => {
		const id = createNewMatch('player-1', 'Alice');
		const state = getLobbyState(id);
		expect(state?.moneymatch).toBeUndefined();
	});

	it('includes moneymatch info for moneymatch', () => {
		const id = createNewMoneymatch('player-1', 'Alice', 100_000_000n, 'wallet-A');
		const state = getLobbyState(id);
		expect(state?.moneymatch).toBeDefined();
		expect(state?.moneymatch?.betAmountLamports).toBe(100_000_000);
		expect(state?.moneymatch?.escrowStatus).toBe('awaiting_deposits');
		expect(state?.moneymatch?.escrowAddress).toBe(escrowKeypair.publicKey.toBase58());
		expect(state?.moneymatch?.playerADeposited).toBe(false);
		expect(state?.moneymatch?.playerBDeposited).toBe(false);
	});

	it('includes deposit tx signatures', () => {
		const id = createNewMoneymatch('player-1', 'Alice', 100_000_000n, 'wallet-A');
		const match = getMatch(id)!;
		match.deposits.playerA.txSignature = 'sig-a';
		match.deposits.playerA.verified = true;

		const state = getLobbyState(id);
		expect(state?.moneymatch?.playerATxSignature).toBe('sig-a');
		expect(state?.moneymatch?.playerADeposited).toBe(true);
	});
});

// ── broadcastDepositVerified ───────────────────────────────────

describe('broadcastDepositVerified', () => {
	it('sends correct event shape', () => {
		const id = createNewMatch('player-1', 'Alice');
		const events: string[] = [];

		const controller = {
			enqueue: (msg: string) => events.push(msg),
			close: vi.fn()
		} as unknown as ReadableStreamDefaultController<string>;

		addLobbyStream(id, controller);
		broadcastDepositVerified(id, 'A', 'awaiting_deposits', 'tx-sig-abc');

		expect(events.length).toBe(1);
		const eventStr = events[0];
		expect(eventStr).toContain('lobbyDepositVerified');

		// Parse the data portion
		const dataLine = eventStr.split('\n').find((l: string) => l.startsWith('data:'));
		const data = JSON.parse(dataLine!.replace('data: ', ''));
		expect(data.type).toBe('lobbyDepositVerified');
		expect(data.slot).toBe('A');
		expect(data.escrowStatus).toBe('awaiting_deposits');
		expect(data.txSignature).toBe('tx-sig-abc');

		removeLobbyStream(id, controller);
	});
});

// ── setPlayerReady ─────────────────────────────────────────────

describe('setPlayerReady', () => {
	it('returns success and broadcasts ready state', () => {
		const id = createNewMatch('player-1', 'Alice');
		const events: string[] = [];
		const controller = {
			enqueue: (msg: string) => events.push(msg),
			close: vi.fn()
		} as unknown as ReadableStreamDefaultController<string>;

		addLobbyStream(id, controller);
		const result = setPlayerReady(id, 'player-1', true);

		expect(result.success).toBe(true);
		expect(events.some((e: string) => e.includes('lobbyReadyState'))).toBe(true);

		removeLobbyStream(id, controller);
	});

	it('returns error for invalid match/player', () => {
		const result = setPlayerReady('nonexistent', 'player-1', true);
		expect(result.success).toBe(false);
		expect(result.error).toBe('Cannot set ready state');
	});

	afterEach(() => {
		// Clean up matches created in tests
	});
});
