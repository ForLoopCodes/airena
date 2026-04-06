import { env } from '$env/dynamic/private';
import { json } from '@sveltejs/kit';
import { callOpenRouter } from '$lib/server/llm/openrouter.js';
import type { RequestHandler } from './$types.js';

const PRIMARY_HELP_MODEL = 'nvidia/nemotron-nano-9b-v2:free';
const FALLBACK_HELP_MODEL = 'nvidia/nemotron-3-nano-30b-a3b:free';
const MAX_QUERY_LENGTH = 1200;
const helpLimiter = new Map<string, number>();

function canSendHelpRequest(clientKey: string): boolean {
	const now = Date.now();
	const lastRequest = helpLimiter.get(clientKey) ?? 0;
	if (now - lastRequest < 1500) return false;
	helpLimiter.set(clientKey, now);
	return true;
}

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	if (!canSendHelpRequest(getClientAddress())) {
		return json(
			{ error: 'Please wait a moment before sending another question.' },
			{ status: 429 }
		);
	}

	const apiKey = env.OPENROUTER_API_KEY;
	if (!apiKey) {
		return json({ error: 'Help assistant is not configured on this server.' }, { status: 503 });
	}

	const body = (await request.json().catch(() => ({}))) as { query?: string };
	const query = String(body.query ?? '').trim();
	if (!query) return json({ error: 'Please enter a question.' }, { status: 400 });
	if (query.length > MAX_QUERY_LENGTH) {
		return json(
			{ error: `Question is too long. Keep it under ${MAX_QUERY_LENGTH} characters.` },
			{ status: 400 }
		);
	}

	const messages = [
		{
			role: 'system' as const,
			content:
				'You are the AIRENA Help assistant. Give practical, concise answers in plain text. Focus on in-game help, loadouts, credits, matches, social flow, and setup issues.'
		},
		{ role: 'user' as const, content: query }
	];

	let model = PRIMARY_HELP_MODEL;
	let result = await callOpenRouter(
		apiKey,
		messages,
		{ model: PRIMARY_HELP_MODEL, temperature: 0.2, maxTokens: 420 },
		15_000
	);

	if ('error' in result) {
		model = FALLBACK_HELP_MODEL;
		result = await callOpenRouter(
			apiKey,
			messages,
			{ model: FALLBACK_HELP_MODEL, temperature: 0.2, maxTokens: 420 },
			15_000
		);
	}

	if ('error' in result) {
		return json(
			{ error: 'Assistant is temporarily unavailable. Please try again.' },
			{ status: 502 }
		);
	}

	const reply = result.response.trim();
	if (!reply) {
		return json(
			{ error: 'Assistant returned an empty response. Please try again.' },
			{ status: 502 }
		);
	}

	return json({ reply, model });
};
