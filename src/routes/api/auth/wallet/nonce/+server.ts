import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { randomBytes } from 'node:crypto';

export const GET: RequestHandler = async ({ cookies }) => {
  const nonce = randomBytes(16).toString('hex');
  cookies.set('airena_wallet_nonce', nonce, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 60 * 10
  });

  return json({
    nonce,
    messagePrefix: 'AIRENA wallet login'
  });
};
