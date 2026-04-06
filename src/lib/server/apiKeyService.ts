import { supabaseAdmin } from '$lib/server/supabase.js';
import { decryptString, encryptString } from '$lib/server/crypto.js';

export async function getDecryptedApiKey(playerId: string): Promise<string | null> {
	const { data } = await supabaseAdmin
		.from('player_api_keys')
		.select('encrypted_key')
		.eq('player_id', playerId)
		.single();

	if (!data) return null;
	return decryptString(data.encrypted_key);
}

export async function saveApiKey(playerId: string, apiKey: string): Promise<string> {
	const encrypted = encryptString(apiKey);
	const keyHint = apiKey.slice(-4);

	await supabaseAdmin.from('player_api_keys').upsert({
		player_id: playerId,
		encrypted_key: encrypted,
		key_hint: keyHint,
		updated_at: new Date().toISOString()
	});

	return keyHint;
}
