import { fail, redirect } from '@sveltejs/kit';
import { generateMap } from '$lib/server/engine/mapGenerator';
import type { Actions, PageServerLoad } from './$types.js';

function getValidRedirect(url: URL): string {
	const redir = url.searchParams.get('redirect');
	if (
		redir &&
		(redir.startsWith('/match/') ||
			redir === '/' ||
			redir.startsWith('/credits') ||
			redir.startsWith('/profile') ||
			redir.startsWith('/admin'))
	) {
		return redir;
	}
	return '/';
}

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) {
		redirect(303, getValidRedirect(url));
	}

	const seed = 42;
	const map = generateMap(seed);

	return {
		redirect: url.searchParams.get('redirect') ?? null,
		map,
		seed
	};
};

export const actions: Actions = {
	login: async ({ request, locals, url }) => {
		const formData = await request.formData();
		const email = formData.get('email') as string;
		const password = formData.get('password') as string;

		if (!email || !password) {
			return fail(400, { email, message: 'Email and password are required.' });
		}

		const { error } = await locals.supabase.auth.signInWithPassword({ email, password });

		if (error) {
			return fail(400, { email, message: error.message });
		}

		redirect(303, getValidRedirect(url));
	},

	register: async ({ request, locals, url }) => {
		const formData = await request.formData();
		const email = formData.get('email') as string;
		const password = formData.get('password') as string;

		if (!email || !password) {
			return fail(400, { email, message: 'Email and password are required.', register: true });
		}

		if (password.length < 6) {
			return fail(400, {
				email,
				message: 'Password must be at least 6 characters.',
				register: true
			});
		}

		const { error } = await locals.supabase.auth.signUp({ email, password });

		if (error) {
			return fail(400, { email, message: error.message, register: true });
		}

		return { email, success: true, confirmEmail: true };
	}
};
