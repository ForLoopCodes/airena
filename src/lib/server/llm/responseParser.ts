// Parses LLM response text into structured UnitAction objects
// Handles thinking tags, markdown blocks, and malformed JSON
import type { UnitAction, Direction } from '$lib/types/game.js';
import { MAX_SCRATCHPAD_LENGTH } from '$lib/types/game.js';

export type ParseResult =
	| {
		readonly ok: true;
		readonly action: UnitAction;
		readonly thinking: string | null;
		readonly scratchpad: string | null;
		readonly plan?: string[];
		readonly commitment?: string;
		readonly mostDangerousEnemy?: string;
		readonly leastDangerousEnemy?: string;
	}
	| { readonly ok: false; readonly reason: string; readonly thinking: string | null; readonly scratchpad: string | null };

const VALID_DIRS: Direction[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function parseResponse(raw: string): ParseResult {
	const trimmed = raw.trim();
	const thinking = trimmed.match(/<thinking>([\s\S]*?)<\/thinking>/)?.[1]?.trim() ?? null;
	let clean = trimmed.replace(/<thinking>[\s\S]*?<\/thinking>/g, '').trim();

	if (clean.includes('<thinking>')) {
		clean = clean.slice(0, clean.indexOf('<thinking>')).trim();
	}

	const scratchpadRaw = clean.match(/<scratchpad>([\s\S]*?)<\/scratchpad>/)?.[1]?.trim() ?? null;
	clean = clean.replace(/<scratchpad>[\s\S]*?<\/scratchpad>/g, '').trim();

	if (clean.includes('<scratchpad>')) {
		clean = clean.slice(0, clean.indexOf('<scratchpad>')).trim();
	}

	const jsonStr = extractJson(clean) ?? extractJson(trimmed);
	if (!jsonStr) return { ok: false, reason: 'No valid JSON found in response', thinking, scratchpad: null };

	let parsed: unknown;
	try { parsed = JSON.parse(jsonStr); } catch {
		return { ok: false, reason: `Invalid JSON: ${jsonStr.slice(0, 100)}`, thinking, scratchpad: null };
	}

	if (typeof parsed !== 'object' || parsed === null) {
		return { ok: false, reason: 'Response is not a JSON object', thinking, scratchpad: null };
	}

	const obj = parsed as Record<string, unknown>;
	const plan = parsePlan(obj.plan);
	const commitment = parseOptionalText(obj.commitment);
	const mostDangerousEnemy = parseOptionalText(obj.mostDangerousEnemy);
	const leastDangerousEnemy = parseOptionalText(obj.leastDangerousEnemy);
	const scratchpad = (scratchpadRaw ?? parseOptionalText(obj.scratchpad))?.slice(0, MAX_SCRATCHPAD_LENGTH) ?? null;
	const extras = {
		plan,
		commitment,
		mostDangerousEnemy,
		leastDangerousEnemy
	};

	if (!('action' in obj) || typeof obj.action !== 'string') {
		return { ok: false, reason: 'Missing or invalid "action" field', thinking, scratchpad };
	}

	switch (obj.action) {
		case 'move': {
			if (!isPositionTuple(obj.target))
				return { ok: false, reason: 'MOVE requires "target" as [x, y]', thinking, scratchpad };
			return {
				ok: true,
				action: { action: 'move', target: [obj.target[0], obj.target[1]] },
				thinking,
				scratchpad,
				...extras
			};
		}
		case 'attack': {
			if (typeof obj.target !== 'string')
				return { ok: false, reason: 'ATTACK requires "target" as string', thinking, scratchpad };
			return { ok: true, action: { action: 'attack', target: obj.target }, thinking, scratchpad, ...extras };
		}
		case 'ability': {
			const result: { action: 'ability'; target?: unknown; direction?: Direction } = { action: 'ability' };
			if ('target' in obj) {
				if (typeof obj.target === 'string') result.target = obj.target;
				else if (isPositionTuple(obj.target)) result.target = [obj.target[0], obj.target[1]];
			}
			if ('direction' in obj && typeof obj.direction === 'string') {
				if (!VALID_DIRS.includes(obj.direction as Direction))
					return { ok: false, reason: `Invalid direction: ${obj.direction}`, thinking, scratchpad };
				result.direction = obj.direction as Direction;
			}
			return { ok: true, action: result as UnitAction, thinking, scratchpad, ...extras };
		}
		case 'wait':
			return { ok: true, action: { action: 'wait' }, thinking, scratchpad, ...extras };
		default:
			return { ok: false, reason: `Unknown action type: ${obj.action}`, thinking, scratchpad };
	}
}

function isPositionTuple(val: unknown): val is [number, number] {
	return Array.isArray(val) && val.length === 2 &&
		typeof val[0] === 'number' && typeof val[1] === 'number' &&
		Number.isInteger(val[0]) && Number.isInteger(val[1]);
}

function parseOptionalText(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const text = value.trim();
	return text.length ? text : undefined;
}

function parsePlan(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const plan = value
		.filter((step): step is string => typeof step === 'string')
		.map((step) => step.trim())
		.filter((step) => step.length > 0);
	return plan.length ? plan : undefined;
}

function extractJson(text: string): string | null {
	const trimmed = text.trim();
	if (!trimmed) return null;

	if (isJsonObject(trimmed)) return trimmed;

	for (const block of extractCodeBlocks(trimmed)) {
		if (isJsonObject(block)) return block;
		const nestedFromBlock = extractFirstJsonObject(block);
		if (nestedFromBlock) return nestedFromBlock;
	}

	return extractFirstJsonObject(trimmed);
}

function extractCodeBlocks(text: string): string[] {
	const blocks: string[] = [];
	const matcher = /```(?:json)?\s*\n?([\s\S]*?)\n?```/gi;
	let match: RegExpExecArray | null;
	while ((match = matcher.exec(text)) !== null) {
		const candidate = match[1]?.trim();
		if (candidate) blocks.push(candidate);
	}
	return blocks;
}

function extractFirstJsonObject(text: string): string | null {
	for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
		let depth = 0;
		let inString = false;
		let escaped = false;

		for (let i = start; i < text.length; i++) {
			const char = text[i];

			if (inString) {
				if (escaped) escaped = false;
				else if (char === '\\') escaped = true;
				else if (char === '"') inString = false;
				continue;
			}

			if (char === '"') {
				inString = true;
				continue;
			}

			if (char === '{') {
				depth++;
				continue;
			}

			if (char === '}') {
				depth--;
				if (depth !== 0) continue;
				const candidate = text.slice(start, i + 1).trim();
				if (isJsonObject(candidate)) return candidate;
				break;
			}
		}
	}

	return null;
}

function isJsonObject(candidate: string): boolean {
	try {
		const parsed = JSON.parse(candidate);
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
	} catch {
		return false;
	}
}
