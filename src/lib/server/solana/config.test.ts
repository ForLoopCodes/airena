import { describe, it, expect, vi } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';

// vi.hoisted() runs at the hoisted level so vi.mock factories can reference it
const { mockEnv } = vi.hoisted(() => {
	const mockEnv: Record<string, string> = {};
	return { mockEnv };
});

vi.mock('$env/dynamic/private', () => ({
	env: mockEnv
}));

// Generate test keypair AFTER mock setup
const testKeypair = Keypair.generate();
const testKeypairBs58 = bs58.encode(testKeypair.secretKey);
const testDevFeeWallet = Keypair.generate().publicKey.toBase58();

// Set default env values
mockEnv.ESCROW_WALLET_PRIVATE_KEY = testKeypairBs58;
mockEnv.DEV_FEE_WALLET_ADDRESS = testDevFeeWallet;
mockEnv.DEV_FEE_BPS = '200';
mockEnv.SOLANA_NETWORK = 'devnet';
mockEnv.SOLANA_RPC_URL = '';

import {
	solToLamports,
	lamportsToSol,
	getDevFeeBps,
	getSolanaNetwork,
	getEscrowKeypair,
	getEscrowPublicKey,
	getDevFeeWallet,
	LAMPORTS_PER_SOL
} from './config.js';

describe('solToLamports', () => {
	it('converts 1 SOL correctly', () => {
		expect(solToLamports(1)).toBe(1_000_000_000n);
	});

	it('handles fractional SOL', () => {
		expect(solToLamports(0.1)).toBe(100_000_000n);
	});

	it('rounds to nearest lamport for tiny fractions', () => {
		const result = solToLamports(0.0000000001);
		expect(result).toBe(0n);
	});

	it('converts 0.5 SOL', () => {
		expect(solToLamports(0.5)).toBe(500_000_000n);
	});

	it('converts 0.01 SOL (min bet)', () => {
		expect(solToLamports(0.01)).toBe(10_000_000n);
	});

	it('converts 100 SOL (max bet)', () => {
		expect(solToLamports(100)).toBe(100_000_000_000n);
	});
});

describe('lamportsToSol', () => {
	it('converts 1 billion lamports to 1 SOL', () => {
		expect(lamportsToSol(1_000_000_000)).toBe(1.0);
	});

	it('handles bigint input', () => {
		expect(lamportsToSol(BigInt(500_000_000))).toBe(0.5);
	});

	it('converts 0 lamports', () => {
		expect(lamportsToSol(0)).toBe(0);
	});

	it('converts small lamport amounts', () => {
		expect(lamportsToSol(1)).toBe(1 / LAMPORTS_PER_SOL);
	});
});

describe('getDevFeeBps', () => {
	it('reads value from env (200 = 2%)', () => {
		expect(getDevFeeBps()).toBe(200);
	});

	it('defaults to 200 when env not set', () => {
		const original = mockEnv.DEV_FEE_BPS;
		mockEnv.DEV_FEE_BPS = '';
		expect(getDevFeeBps()).toBe(200);
		mockEnv.DEV_FEE_BPS = original;
	});
});

describe('getSolanaNetwork', () => {
	it('returns devnet from env', () => {
		expect(getSolanaNetwork()).toBe('devnet');
	});

	it('defaults to mainnet-beta when env not set', () => {
		const original = mockEnv.SOLANA_NETWORK;
		mockEnv.SOLANA_NETWORK = '';
		expect(getSolanaNetwork()).toBe('mainnet-beta');
		mockEnv.SOLANA_NETWORK = original;
	});
});

describe('getEscrowKeypair', () => {
	it('returns keypair from env', () => {
		const keypair = getEscrowKeypair();
		expect(keypair).toBeInstanceOf(Keypair);
		expect(keypair.publicKey.toBase58()).toBe(testKeypair.publicKey.toBase58());
	});

	it('throws when env not set', () => {
		const original = mockEnv.ESCROW_WALLET_PRIVATE_KEY;
		mockEnv.ESCROW_WALLET_PRIVATE_KEY = '';
		expect(() => getEscrowKeypair()).toThrow('ESCROW_WALLET_PRIVATE_KEY not set');
		mockEnv.ESCROW_WALLET_PRIVATE_KEY = original;
	});
});

describe('getEscrowPublicKey', () => {
	it('returns the public key of the escrow keypair', () => {
		const pubkey = getEscrowPublicKey();
		expect(pubkey).toBeInstanceOf(PublicKey);
		expect(pubkey!.toBase58()).toBe(testKeypair.publicKey.toBase58());
	});
});

describe('getDevFeeWallet', () => {
	it('returns PublicKey from env', () => {
		const wallet = getDevFeeWallet();
		expect(wallet).toBeInstanceOf(PublicKey);
		expect(wallet.toBase58()).toBe(testDevFeeWallet);
	});

	it('throws when env not set', () => {
		const original = mockEnv.DEV_FEE_WALLET_ADDRESS;
		mockEnv.DEV_FEE_WALLET_ADDRESS = '';
		expect(() => getDevFeeWallet()).toThrow('DEV_FEE_WALLET_ADDRESS not set');
		mockEnv.DEV_FEE_WALLET_ADDRESS = original;
	});
});
