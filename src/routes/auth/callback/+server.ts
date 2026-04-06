// Handles OAuth callback code exchange and email verification token exchange.
// Extracts auth code or token hash from URL, exchanges for session, sets cookies.
import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { createSupabaseServerClient } from '$lib/server/supabase.js';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const code = url.searchParams.get('code');
	const tokenHash = url.searchParams.get('token_hash');
	const type = url.searchParams.get('type');
	const next = url.searchParams.get('next') ?? '/';
	const supabase = createSupabaseServerClient(cookies);

	if (code) {
		const { error } = await supabase.auth.exchangeCodeForSession(code);
		if (!error) redirect(303, next);
	}

	if (tokenHash && type) {
		const { error } = await supabase.auth.verifyOtp({
			token_hash: tokenHash,
			type: type as 'signup' | 'email' | 'recovery' | 'invite' | 'email_change'
		});
		if (!error) redirect(303, next);
	}

	redirect(303, '/login?error=auth_callback_failed');
};
