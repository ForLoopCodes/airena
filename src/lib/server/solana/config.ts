import { Connection, Keypair, PublicKey, clusterApiUrl } from '@solana/web3.js';
import bs58 from 'bs58';
import { env } from '$env/dynamic/private';

export type SolanaNetwork = 'devnet' | 'mainnet-beta';

export function getSolanaNetwork(): SolanaNetwork {
	return (env.SOLANA_NETWORK as SolanaNetwork) || 'mainnet-beta';
}

export function getSolanaConnection(): Connection {
	const rpcUrl = env.SOLANA_RPC_URL || clusterApiUrl(getSolanaNetwork());
	return new Connection(rpcUrl, {
		commitment: 'confirmed',
		confirmTransactionInitialTimeout: 60_000
	});
}

export function getEscrowKeypair(): Keypair {
	const secret = env.ESCROW_WALLET_PRIVATE_KEY;
	if (!secret || secret === 'your-base58-encoded-keypair') {
		throw new Error('ESCROW_WALLET_PRIVATE_KEY not set');
	}
	return Keypair.fromSecretKey(bs58.decode(secret));
}

export function getEscrowPublicKey(): PublicKey | null {
	try {
		return getEscrowKeypair().publicKey;
	} catch {
		return null;
	}
}

export function getDevFeeWallet(): PublicKey {
	const addr = env.DEV_FEE_WALLET_ADDRESS;
	if (!addr || addr === 'your-base58-public-key') {
		throw new Error('DEV_FEE_WALLET_ADDRESS not set');
	}
	return new PublicKey(addr);
}

export function getDevFeeBps(): number {
	return parseInt(env.DEV_FEE_BPS || '200', 10);
}

export const LAMPORTS_PER_SOL = 1_000_000_000;

export function lamportsToSol(lamports: number | bigint): number {
	return Number(lamports) / LAMPORTS_PER_SOL;
}

export function solToLamports(sol: number): bigint {
	return BigInt(Math.round(sol * LAMPORTS_PER_SOL));
}
