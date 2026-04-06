import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { signInOrCreateWalletUser, verifyWalletLoginSignature } from '$lib/server/auth/walletAuth.js';

export const POST: RequestHandler = async ({ request, cookies, locals, url }) => {
  const body = (await request.json().catch(() => ({}))) as {
    walletAddress?: string;
    message?: string;
    signature?: string;
    displayName?: string;
    redirect?: string;
  };

  const walletAddress = String(body.walletAddress ?? '').trim();
  const message = String(body.message ?? '');
  const signature = String(body.signature ?? '').trim();
  const nonce = cookies.get('airena_wallet_nonce') ?? '';

  if (!walletAddress || !message || !signature || !nonce) {
    return json({ error: 'Missing wallet login payload' }, { status: 400 });
  }

  const verified = verifyWalletLoginSignature({
    walletAddress,
    message,
    signatureBase58: signature,
    nonce
  });

  if (!verified) {
    return json({ error: 'Wallet signature verification failed' }, { status: 401 });
  }

  const signIn = await signInOrCreateWalletUser({
    supabase: locals.supabase,
    walletAddress,
    displayName: body.displayName
  });

  if (!signIn.success) {
    return json({ error: signIn.error ?? 'Wallet login failed' }, { status: 400 });
  }

  cookies.delete('airena_wallet_nonce', { path: '/' });

  const requestedRedirect = String(body.redirect ?? '').trim();
  const safeRedirect =
    requestedRedirect.startsWith('/match/') ||
      requestedRedirect === '/' ||
      requestedRedirect.startsWith('/credits') ||
      requestedRedirect.startsWith('/profile') ||
      requestedRedirect.startsWith('/admin')
      ? requestedRedirect
      : '/';

  return json({ success: true, redirectTo: safeRedirect || url.searchParams.get('redirect') || '/' });
};
