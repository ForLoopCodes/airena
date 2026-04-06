import { generateMap } from '$lib/server/engine/mapGenerator.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import { fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types.js';

export const load: PageServerLoad = async ({ locals }) => {
	const seed = 42;

	let isOwner = false;
	if (locals.user) {
		const { data: profile } = await supabaseAdmin
			.from('users')
			.select('display_name')
			.eq('id', locals.user.id)
			.single();
		isOwner = profile?.display_name === '1owroller';
	}

	const { data: rows } = await supabaseAdmin
		.from('docs_content')
		.select('tab_id, html_content');

	const docsContent: Record<string, string> = {};
	for (const row of rows ?? []) {
		docsContent[row.tab_id] = row.html_content;
	}

	return { map: generateMap(seed), seed, isOwner, docsContent };
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Not authenticated' });

		const { data: profile } = await supabaseAdmin
			.from('users')
			.select('display_name')
			.eq('id', locals.user.id)
			.single();
		if (profile?.display_name !== '1owroller') return fail(403, { message: 'Forbidden' });

		const formData = await request.formData();
		const tabId = String(formData.get('tabId') ?? '').trim();
		const htmlContent = String(formData.get('htmlContent') ?? '');

		if (!['introduction', 'agents', 'onchain'].includes(tabId)) {
			return fail(400, { message: 'Invalid tab' });
		}

		const { error } = await supabaseAdmin.from('docs_content').upsert(
			{
				tab_id: tabId,
				html_content: htmlContent,
				updated_at: new Date().toISOString(),
				updated_by: locals.user.id
			},
			{ onConflict: 'tab_id' }
		);

		if (error) return fail(500, { message: error.message });
		return { success: true };
	},

	reset: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Not authenticated' });

		const { data: profile } = await supabaseAdmin
			.from('users')
			.select('display_name')
			.eq('id', locals.user.id)
			.single();
		if (profile?.display_name !== '1owroller') return fail(403, { message: 'Forbidden' });

		const formData = await request.formData();
		const tabId = String(formData.get('tabId') ?? '').trim();

		if (!['introduction', 'agents', 'onchain'].includes(tabId)) {
			return fail(400, { message: 'Invalid tab' });
		}

		await supabaseAdmin.from('docs_content').delete().eq('tab_id', tabId);
		return { success: true };
	}
};
