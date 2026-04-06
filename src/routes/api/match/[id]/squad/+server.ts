// Accepts squad submissions and validates payloads
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import type { SquadSelectionRequest } from '$lib/types/protocol.js';
import { submitPlayerSquad } from '$lib/server/match/matchManager.js';
import { FREE_MODEL } from '$lib/utils/models.js';

const VALID_REASONING_EFFORTS = new Set(['xhigh', 'high', 'medium', 'low', 'minimal', 'none']);

export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const matchId = params.id;
	const { squad } = (await request.json()) as { squad?: SquadSelectionRequest };

	if (!squad) {
		return json({ error: 'Missing squad' }, { status: 400 });
	}

	if (!squad.units || squad.units.length !== 5) {
		return json({ error: 'Need exactly 5 units' }, { status: 400 });
	}

	if (squad.reasoningEffort && !VALID_REASONING_EFFORTS.has(squad.reasoningEffort)) {
		return json({ error: 'Invalid reasoning effort value' }, { status: 400 });
	}

	for (const unit of squad.units) {
		if (!unit.unitClass || !unit.name || !unit.model || !unit.prompt) {
			return json({ error: 'Each unit needs unitClass, name, model, and prompt' }, { status: 400 });
		}
		if (unit.prompt.length > 3000) {
			return json({ error: `Prompt for ${unit.name} exceeds 3000 characters` }, { status: 400 });
		}
		if (unit.temperature < 0 || unit.temperature > 2) {
			return json({ error: `Temperature for ${unit.name} must be 0-2` }, { status: 400 });
		}
		if (unit.maxTokens < 512 || unit.maxTokens > 2048) {
			return json({ error: `maxTokens for ${unit.name} must be 512-2048` }, { status: 400 });
		}
	}

	const usesNonFreeModel = squad.units.some((u) => u.model !== FREE_MODEL);
	if (usesNonFreeModel && !squad.openrouterApiKey) {
		return json(
			{ error: 'Custom models require an OpenRouter API key' },
			{ status: 400 }
		);
	}

	const result = submitPlayerSquad(matchId, locals.user.id, squad);
	if (!result.success) {
		return json({ error: result.error }, { status: 400 });
	}

	return json({ success: true });
};
