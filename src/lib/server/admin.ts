import { supabaseAdmin } from './supabase.js';

export async function isAdminUser(userId: string): Promise<boolean> {
	const { data } = await supabaseAdmin
		.from('admin_users')
		.select('user_id')
		.eq('user_id', userId)
		.maybeSingle();
	return !!data;
}
