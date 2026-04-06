import { PublicKey, Transaction, SystemProgram, sendAndConfirmTransaction } from '@solana/web3.js';
import {
	getSolanaConnection,
	getEscrowKeypair,
	getEscrowPublicKey,
	getDevFeeWallet,
	getDevFeeBps
} from './config.js';
import { supabaseAdmin } from '../supabase.js';
import { getMatch } from '../match/matchStore.js';
import { addToPrizePool } from './prizePool.js';

const MAX_VERIFICATION_RETRIES = 10;
const VERIFICATION_POLL_MS = 3000;

export async function verifyEscrowTransfer(
	playerWallet: string,
	txSignature: string,
	expectedLamports: bigint
): Promise<{ verified: boolean; error?: string }> {
	const connection = getSolanaConnection();
	const escrowPubkey = getEscrowPublicKey();
	if (!escrowPubkey) return { verified: false, error: 'Escrow wallet not configured' };

	for (let i = 0; i < MAX_VERIFICATION_RETRIES; i++) {
		const tx = await connection.getTransaction(txSignature, {
			commitment: 'confirmed',
			maxSupportedTransactionVersion: 0
		});

		if (!tx) {
			await sleep(VERIFICATION_POLL_MS);
			continue;
		}

		const preBalances = tx.meta?.preBalances ?? [];
		const postBalances = tx.meta?.postBalances ?? [];
		const accountKeys = tx.transaction.message.getAccountKeys().staticAccountKeys;

		const escrowIndex = accountKeys.findIndex((key) => key.toBase58() === escrowPubkey.toBase58());

		if (escrowIndex === -1) {
			return { verified: false, error: 'Escrow wallet not found in transaction' };
		}

		const received = BigInt(postBalances[escrowIndex]) - BigInt(preBalances[escrowIndex]);

		if (received < expectedLamports) {
			return {
				verified: false,
				error: `Received ${received} lamports, expected ${expectedLamports}`
			};
		}

		const senderKey = accountKeys[0];
		if (senderKey.toBase58() !== playerWallet) {
			return { verified: false, error: 'Transaction sender does not match player wallet' };
		}

		return { verified: true };
	}

	return { verified: false, error: 'Transaction not confirmed within timeout' };
}

export async function verifyDeposit(
	playerWallet: string,
	txSignature: string,
	expectedLamports: bigint,
	matchId: string,
	playerId: string
): Promise<{ verified: boolean; error?: string }> {
	const result = await verifyEscrowTransfer(playerWallet, txSignature, expectedLamports);
	if (!result.verified) return result;

	await supabaseAdmin
		.from('moneymatch_transactions')
		.update({
			status: 'confirmed',
			confirmed_at: new Date().toISOString(),
			sol_signature: txSignature
		})
		.eq('match_id', matchId)
		.eq('player_id', playerId)
		.eq('tx_type', 'deposit');

	return { verified: true };
}

export async function payoutWinner(
	matchId: string,
	winnerPlayerId: string,
	winnerWalletAddress: string,
	totalPotLamports: bigint
): Promise<{ success: boolean; txSignature?: string; error?: string }> {
	const connection = getSolanaConnection();
	const escrow = getEscrowKeypair();
	const devFeeWallet = getDevFeeWallet();
	const devFeeBps = getDevFeeBps();

	const rawDevFee = (totalPotLamports * BigInt(devFeeBps)) / 10000n;

	// If dev fee wallet doesn't exist on-chain, the transfer must meet
	// rent-exempt minimum or Solana will reject the transaction.
	let actualDevFee = rawDevFee;
	if (rawDevFee > 0n) {
		const devFeeAcct = await connection.getAccountInfo(devFeeWallet);
		if (!devFeeAcct) {
			const rentExempt = await connection.getMinimumBalanceForRentExemption(0);
			if (rawDevFee < BigInt(rentExempt)) {
				console.warn(
					`Dev fee ${rawDevFee} lamports below rent-exempt minimum ${rentExempt}, skipping dev fee`
				);
				actualDevFee = 0n;
			}
		}
	}

	// Split dev fee: 50% to dev wallet, 50% stays in escrow as prize pool
	const prizePoolShare = actualDevFee / 2n;
	const devShare = actualDevFee - prizePoolShare;
	const winnerPayout = totalPotLamports - actualDevFee;

	const tx = new Transaction();

	tx.add(
		SystemProgram.transfer({
			fromPubkey: escrow.publicKey,
			toPubkey: new PublicKey(winnerWalletAddress),
			lamports: Number(winnerPayout)
		})
	);

	if (devShare > 0n) {
		tx.add(
			SystemProgram.transfer({
				fromPubkey: escrow.publicKey,
				toPubkey: devFeeWallet,
				lamports: Number(devShare)
			})
		);
	}

	try {
		const signature = await sendAndConfirmTransaction(connection, tx, [escrow]);

		await supabaseAdmin.from('moneymatch_transactions').insert({
			match_id: matchId,
			player_id: winnerPlayerId,
			tx_type: 'payout',
			amount_lamports: Number(winnerPayout),
			sol_signature: signature,
			wallet_address: winnerWalletAddress,
			status: 'confirmed',
			confirmed_at: new Date().toISOString()
		});

		if (devShare > 0n) {
			await supabaseAdmin.from('moneymatch_transactions').insert({
				match_id: matchId,
				player_id: winnerPlayerId,
				tx_type: 'dev_fee',
				amount_lamports: Number(devShare),
				sol_signature: signature,
				wallet_address: devFeeWallet.toBase58(),
				status: 'confirmed',
				confirmed_at: new Date().toISOString()
			});
		}

		// Record prize pool share (stays in escrow, tracked in DB)
		if (prizePoolShare > 0n) {
			await addToPrizePool({ lamports: prizePoolShare, matchId, txSignature: signature });
		}

		await supabaseAdmin.from('matches').update({ escrow_status: 'paid_out' }).eq('id', matchId);

		return { success: true, txSignature: signature };
	} catch (err) {
		return { success: false, error: err instanceof Error ? err.message : 'Payout failed' };
	}
}

export async function refundDeposit(
	matchId: string,
	playerId: string,
	walletAddress: string,
	amountLamports: bigint
): Promise<{ success: boolean; txSignature?: string; error?: string }> {
	const connection = getSolanaConnection();
	const escrow = getEscrowKeypair();

	const tx = new Transaction().add(
		SystemProgram.transfer({
			fromPubkey: escrow.publicKey,
			toPubkey: new PublicKey(walletAddress),
			lamports: Number(amountLamports)
		})
	);

	try {
		const signature = await sendAndConfirmTransaction(connection, tx, [escrow]);

		await supabaseAdmin.from('moneymatch_transactions').insert({
			match_id: matchId,
			player_id: playerId,
			tx_type: 'refund',
			amount_lamports: Number(amountLamports),
			sol_signature: signature,
			wallet_address: walletAddress,
			status: 'confirmed',
			confirmed_at: new Date().toISOString()
		});

		return { success: true, txSignature: signature };
	} catch (err) {
		return { success: false, error: err instanceof Error ? err.message : 'Refund failed' };
	}
}

export async function handleMoneyMatchPayout(
	matchId: string,
	winner: 'A' | 'B' | 'draw'
): Promise<void> {
	const match = getMatch(matchId);
	if (!match || !match.isMoneymatch || !match.betAmountLamports) return;

	if (winner === 'draw') {
		// Refund both players, no dev fee
		if (match.deposits.playerA.walletAddress && match.playerA) {
			await refundDeposit(
				matchId,
				match.playerA.id,
				match.deposits.playerA.walletAddress,
				match.betAmountLamports
			);
		}
		if (match.deposits.playerB.walletAddress && match.playerB) {
			await refundDeposit(
				matchId,
				match.playerB.id,
				match.deposits.playerB.walletAddress,
				match.betAmountLamports
			);
		}
		await supabaseAdmin.from('matches').update({ escrow_status: 'refunded' }).eq('id', matchId);
		return;
	}

	const totalPot = match.betAmountLamports * 2n;
	const winnerDeposit = winner === 'A' ? match.deposits.playerA : match.deposits.playerB;
	const winnerPlayer = winner === 'A' ? match.playerA : match.playerB;

	if (!winnerDeposit.walletAddress || !winnerPlayer) {
		console.error(`Moneymatch payout failed: missing wallet for winner ${winner}`);
		return;
	}

	const result = await payoutWinner(
		matchId,
		winnerPlayer.id,
		winnerDeposit.walletAddress,
		totalPot
	);

	if (!result.success) {
		console.error(`Moneymatch payout failed for ${matchId}:`, result.error);
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
