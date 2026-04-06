import { createHash } from 'node:crypto';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { PublicKey } from '@solana/web3.js';
import { getAddress, isAddress, verifyMessage } from 'ethers';
import { SUPABASE_SERVICE_ROLE_KEY } from '$env/static/private';
import { supabaseAdmin } from '$lib/server/supabase.js';
import type { SupabaseClient } from '@supabase/supabase-js';

function deriveWalletEmail(walletAddress: string): string {
  return `wallet_${walletAddress.toLowerCase()}@wallet.airena.local`;
}

function deriveWalletPassword(walletAddress: string): string {
  return createHash('sha256')
    .update(`airena-wallet-login:${SUPABASE_SERVICE_ROLE_KEY}:${walletAddress.toLowerCase()}`)
    .digest('hex');
}

function deriveReferralCode(userId: string): string {
  return userId.replace(/-/g, '').slice(0, 10).toUpperCase();
}

function isEvmAddress(address: string): boolean {
  return isAddress(address);
}

function isSolanaAddress(address: string): boolean {
  try {
    new PublicKey(address);
    return true;
  } catch {
    return false;
  }
}

export function verifyWalletLoginSignature(input: {
  walletAddress: string;
  message: string;
  signatureBase58: string;
  nonce: string;
}): boolean {
  if (!input.message.includes(input.nonce)) return false;

  if (isEvmAddress(input.walletAddress)) {
    try {
      const recovered = verifyMessage(input.message, input.signatureBase58);
      return getAddress(recovered) === getAddress(input.walletAddress);
    } catch {
      return false;
    }
  }

  if (!isSolanaAddress(input.walletAddress)) return false;

  try {
    const publicKey = new PublicKey(input.walletAddress);
    const signature = bs58.decode(input.signatureBase58);
    const messageBytes = new TextEncoder().encode(input.message);

    return nacl.sign.detached.verify(messageBytes, signature, publicKey.toBytes());
  } catch {
    return false;
  }
}

export async function signInOrCreateWalletUser(input: {
  supabase: SupabaseClient;
  walletAddress: string;
  displayName?: string;
}): Promise<{ success: boolean; error?: string }> {
  const email = deriveWalletEmail(input.walletAddress);
  const password = deriveWalletPassword(input.walletAddress);
  const displayName = input.displayName?.trim() || `${input.walletAddress.slice(0, 4)}...${input.walletAddress.slice(-4)}`;

  const signIn = await input.supabase.auth.signInWithPassword({ email, password });
  if (!signIn.error) {
    await syncWalletProfile(signIn.data.user?.id, input.walletAddress, displayName);
    return { success: true };
  }

  const createResult = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      wallet_address: input.walletAddress,
      display_name: displayName
    }
  });

  if (createResult.error && !createResult.error.message.toLowerCase().includes('already')) {
    return { success: false, error: createResult.error.message };
  }

  const retrySignIn = await input.supabase.auth.signInWithPassword({ email, password });
  if (retrySignIn.error) {
    return { success: false, error: retrySignIn.error.message };
  }

  await syncWalletProfile(retrySignIn.data.user?.id, input.walletAddress, displayName);
  return { success: true };
}

async function syncWalletProfile(userId: string | undefined, walletAddress: string, displayName: string): Promise<void> {
  if (!userId) return;

  await supabaseAdmin.from('users').upsert({
    id: userId,
    email: deriveWalletEmail(walletAddress),
    display_name: displayName,
    auth_provider: 'wallet',
    wallet_address: walletAddress,
    referral_code: deriveReferralCode(userId),
    updated_at: new Date().toISOString()
  });

  await supabaseAdmin.from('player_wallets').upsert({
    player_id: userId,
    wallet_address: walletAddress,
    linked_at: new Date().toISOString()
  });
}
