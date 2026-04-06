import { describe, it, expect, beforeEach } from 'vitest';
import {
	createMatch,
	createMoneymatch,
	getMatch,
	joinMatch,
	canStartMatch,
	deleteMatch,
	setReady,
	submitSquad,
	listMatches
} from './matchStore.js';
import type { SquadSelectionRequest } from '$lib/types/protocol.js';

// Helper to build a minimal squad for canStartMatch tests
function makeSquad(): SquadSelectionRequest {
	return {
		openrouterApiKey: 'sk-test',
		units: [
			{ slotIndex: 0, unitClass: 'warrior', prompt: 'fight', name: 'W', model: 'test', temperature: 0.3, maxTokens: 1024 },
			{ slotIndex: 1, unitClass: 'lancer', prompt: 'fight', name: 'L', model: 'test', temperature: 0.3, maxTokens: 1024 },
			{ slotIndex: 2, unitClass: 'archer', prompt: 'fight', name: 'A', model: 'test', temperature: 0.3, maxTokens: 1024 },
			{ slotIndex: 3, unitClass: 'monk', prompt: 'heal', name: 'M', model: 'test', temperature: 0.3, maxTokens: 1024 },
			{ slotIndex: 4, unitClass: 'scout', prompt: 'scout', name: 'S', model: 'test', temperature: 0.3, maxTokens: 1024 }
		]
	};
}

describe('createMatch', () => {
	it('stores a regular match', () => {
		const match = createMatch('test-reg-1', 'player-1', 'Alice');
		expect(match.matchId).toBe('test-reg-1');
		expect(match.phase).toBe('lobby');
		expect(match.isMoneymatch).toBe(false);
		expect(match.betAmountLamports).toBeNull();
		expect(match.escrowStatus).toBeNull();
		expect(match.playerA?.displayName).toBe('Alice');
		expect(match.playerB).toBeNull();
	});
});

describe('createMoneymatch', () => {
	it('stores match with correct moneymatch fields', () => {
		const match = createMoneymatch('test-mm-1', 'player-1', 'Alice', 100_000_000n, 'wallet-A');
		expect(match.isMoneymatch).toBe(true);
		expect(match.betAmountLamports).toBe(100_000_000n);
		expect(match.escrowStatus).toBe('awaiting_deposits');
	});

	it('sets playerA wallet address', () => {
		const match = createMoneymatch('test-mm-2', 'player-1', 'Alice', 100_000_000n, 'wallet-A');
		expect(match.deposits.playerA.walletAddress).toBe('wallet-A');
		expect(match.deposits.playerA.verified).toBe(false);
		expect(match.deposits.playerA.txSignature).toBeNull();
	});

	it('leaves playerB deposit empty', () => {
		const match = createMoneymatch('test-mm-3', 'player-1', 'Alice', 100_000_000n, 'wallet-A');
		expect(match.deposits.playerB.walletAddress).toBeNull();
		expect(match.deposits.playerB.verified).toBe(false);
	});
});

describe('getMatch', () => {
	it('returns match by ID', () => {
		createMatch('test-get-1', 'p1', 'Alice');
		expect(getMatch('test-get-1')).toBeDefined();
		expect(getMatch('test-get-1')?.matchId).toBe('test-get-1');
	});

	it('returns undefined for unknown ID', () => {
		expect(getMatch('nonexistent-id')).toBeUndefined();
	});
});

describe('joinMatch', () => {
	it('sets playerB correctly', () => {
		createMatch('test-join-1', 'p1', 'Alice');
		const result = joinMatch('test-join-1', 'p2', 'Bob');
		expect(result).not.toBeNull();
		expect(result?.playerB?.id).toBe('p2');
		expect(result?.playerB?.displayName).toBe('Bob');
		expect(result?.playerB?.ready).toBe(false);
	});

	it('returns null if playerB already set', () => {
		createMatch('test-join-2', 'p1', 'Alice');
		joinMatch('test-join-2', 'p2', 'Bob');
		const result = joinMatch('test-join-2', 'p3', 'Charlie');
		expect(result).toBeNull();
	});

	it('returns null if phase is not lobby', () => {
		const match = createMatch('test-join-3', 'p1', 'Alice');
		match.phase = 'running';
		const result = joinMatch('test-join-3', 'p2', 'Bob');
		expect(result).toBeNull();
	});

	it('returns null for unknown match', () => {
		const result = joinMatch('nonexistent', 'p2', 'Bob');
		expect(result).toBeNull();
	});
});

describe('setReady', () => {
	it('sets player ready state', () => {
		createMatch('test-ready-1', 'p1', 'Alice');
		const result = setReady('test-ready-1', 'p1', true);
		expect(result).toBe(true);
		expect(getMatch('test-ready-1')?.playerA?.ready).toBe(true);
	});

	it('returns false for unknown player', () => {
		createMatch('test-ready-2', 'p1', 'Alice');
		expect(setReady('test-ready-2', 'unknown', true)).toBe(false);
	});

	it('returns false for wrong phase', () => {
		const match = createMatch('test-ready-3', 'p1', 'Alice');
		match.phase = 'finished';
		expect(setReady('test-ready-3', 'p1', true)).toBe(false);
	});
});

describe('submitSquad', () => {
	it('stores squad for player', () => {
		createMatch('test-squad-1', 'p1', 'Alice');
		const squad = makeSquad();
		const result = submitSquad('test-squad-1', 'p1', squad);
		expect(result).toBe(true);
		expect(getMatch('test-squad-1')?.playerA?.squad).toBe(squad);
	});

	it('returns false for unknown player', () => {
		createMatch('test-squad-2', 'p1', 'Alice');
		expect(submitSquad('test-squad-2', 'unknown', makeSquad())).toBe(false);
	});
});

describe('canStartMatch', () => {
	function setupReadyMatch(matchId: string, isMoneymatch = false) {
		const match = isMoneymatch
			? createMoneymatch(matchId, 'p1', 'Alice', 100_000_000n, 'wallet-A')
			: createMatch(matchId, 'p1', 'Alice');
		joinMatch(matchId, 'p2', 'Bob');
		submitSquad(matchId, 'p1', makeSquad());
		submitSquad(matchId, 'p2', makeSquad());
		setReady(matchId, 'p1', true);
		setReady(matchId, 'p2', true);
		return match;
	}

	it('returns true when both ready for regular match', () => {
		setupReadyMatch('test-can-1');
		expect(canStartMatch('test-can-1')).toBe(true);
	});

	it('returns false when not both ready', () => {
		createMatch('test-can-2', 'p1', 'Alice');
		joinMatch('test-can-2', 'p2', 'Bob');
		submitSquad('test-can-2', 'p1', makeSquad());
		submitSquad('test-can-2', 'p2', makeSquad());
		setReady('test-can-2', 'p1', true);
		// p2 not ready
		expect(canStartMatch('test-can-2')).toBe(false);
	});

	it('requires escrowStatus funded for moneymatch', () => {
		setupReadyMatch('test-can-3', true);
		// escrowStatus is 'awaiting_deposits'
		expect(canStartMatch('test-can-3')).toBe(false);
	});

	it('returns true when moneymatch is funded', () => {
		const match = setupReadyMatch('test-can-4', true);
		match.escrowStatus = 'funded';
		expect(canStartMatch('test-can-4')).toBe(true);
	});

	it('returns false for non-moneymatch without escrow check', () => {
		// Regular match - no escrow check needed
		setupReadyMatch('test-can-5');
		expect(canStartMatch('test-can-5')).toBe(true);
	});

	it('returns false for unknown match', () => {
		expect(canStartMatch('nonexistent')).toBe(false);
	});
});

describe('deleteMatch', () => {
	it('removes match from store', () => {
		createMatch('test-del-1', 'p1', 'Alice');
		expect(getMatch('test-del-1')).toBeDefined();
		deleteMatch('test-del-1');
		expect(getMatch('test-del-1')).toBeUndefined();
	});
});

describe('listMatches', () => {
	it('returns all matches', () => {
		const before = listMatches().length;
		createMatch('test-list-1', 'p1', 'Alice');
		createMatch('test-list-2', 'p2', 'Bob');
		expect(listMatches().length).toBe(before + 2);
	});
});
