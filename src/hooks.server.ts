// Handles app-wide request lifecycle, auth context, and profile bootstrap behavior.
// Initializes Supabase clients and safely forwards required response header metadata.
import type { Handle } from '@sveltejs/kit';
import { createSupabaseServerClient, supabaseAdmin } from '$lib/server/supabase.js';

function deriveReferralCode(userId: string): string {
	return userId.replace(/-/g, '').slice(0, 10).toUpperCase();
}

export const handle: Handle = async ({ event, resolve }) => {
	const supabase = createSupabaseServerClient(event.cookies);
	event.locals.supabase = supabase;

	const {
		data: { user },
		error: authError
	} = await supabase.auth.getUser();

	if (authError) {
		// Stale/invalid refresh token — clear the session and treat as logged out
		await supabase.auth.signOut();
		event.locals.user = null;
	} else {
		event.locals.user = user;
	}

	if (event.locals.user) {
		const user = event.locals.user;
		const profilePayload = {
			id: user.id,
			email: user.email ?? `${user.id}@placeholder.local`,
			display_name: user.email?.split('@')[0] ?? user.id.slice(0, 8),
			auth_provider: (user.app_metadata?.provider as string | undefined) ?? 'email',
			avatar_url: (user.user_metadata?.avatar_url as string | undefined) ?? null,
			x_username: (user.user_metadata?.user_name as string | undefined) ?? null,
			referral_code: deriveReferralCode(user.id),
			updated_at: new Date().toISOString()
		};

		const profileUpsert = await supabaseAdmin
			.from('users')
			.upsert(profilePayload, { onConflict: 'id' });

		if (profileUpsert.error?.message.toLowerCase().includes('users_email_key')) {
			await supabaseAdmin.from('users').upsert(
				{
					...profilePayload,
					email: `${user.id}@placeholder.local`
				},
				{ onConflict: 'id' }
			);
		}

		const { data: existing } = await supabaseAdmin
			.from('player_ratings')
			.select('player_id')
			.eq('player_id', user.id)
			.single();

		if (!existing) {
			await supabaseAdmin.from('player_ratings').insert({ player_id: user.id });
		}
	}

	return resolve(event, {
		filterSerializedResponseHeaders(name) {
			return name === 'content-range' || name === 'x-supabase-api-version';
		}
	});
};
