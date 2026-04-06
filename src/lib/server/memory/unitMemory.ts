// In-memory unit slot memory with entry and character limits
// MVP store — production would use Supabase persistence
import type { UnitMemoryEntry } from '$lib/types/game.js';
import { supabaseAdmin } from '$lib/server/supabase.js';
import { embedText } from './memoryRetrieval.js';

const MAX_ENTRIES = 10;
const MAX_CHARS = 2000;
const unitSlotMemories = new Map<string, UnitMemoryEntry[]>();

export function getUnitMemory(unitSlotId: string): UnitMemoryEntry[] {
	return unitSlotMemories.get(unitSlotId) ?? [];
}

export function addMemoryEntry(unitSlotId: string, entry: UnitMemoryEntry): void {
	const enrichedEntry: UnitMemoryEntry = {
		...entry,
		tags: entry.tags?.filter(Boolean),
		embedding: entry.embedding?.length ? entry.embedding : embedText(entry.content)
	};
	const entries = [...(unitSlotMemories.get(unitSlotId) ?? []), enrichedEntry];
	unitSlotMemories.set(unitSlotId, trimMemory(entries));
	void persistUnitMemory(unitSlotId);
}

export function clearUnitMemory(unitSlotId: string): void {
	unitSlotMemories.delete(unitSlotId);
}

export function getAllUnitSlots(): string[] {
	return [...unitSlotMemories.keys()];
}

export async function loadMatchMemories(
	unitSlotMapping: Map<string, string>
): Promise<Map<string, UnitMemoryEntry[]>> {
	const memories = new Map<string, UnitMemoryEntry[]>();
	if (!unitSlotMapping.size) return memories;

	const slotIds = [...new Set(unitSlotMapping.values())];
	const { data, error } = await supabaseAdmin
		.from('unit_slots')
		.select('id,memory_entries')
		.in('id', slotIds);

	if (error) {
		console.error('Failed to load unit memories from Supabase:', error);
	}

	for (const row of data ?? []) {
		const entries = trimMemory(parseMemoryEntries(row.memory_entries));
		unitSlotMemories.set(row.id, entries);
	}

	for (const [unitId, slotId] of unitSlotMapping)
		memories.set(unitId, getUnitMemory(slotId));
	return memories;
}

async function persistUnitMemory(unitSlotId: string): Promise<void> {
	const memoryEntries = unitSlotMemories.get(unitSlotId);
	if (!memoryEntries) return;

	const { error } = await supabaseAdmin
		.from('unit_slots')
		.update({ memory_entries: memoryEntries })
		.eq('id', unitSlotId);

	if (error) {
		console.error('Failed to persist unit memory:', error);
	}
}

function parseMemoryEntries(value: unknown): UnitMemoryEntry[] {
	if (!Array.isArray(value)) return [];
	const entries: UnitMemoryEntry[] = [];
	for (const item of value) {
		if (!item || typeof item !== 'object') continue;
		const record = item as Record<string, unknown>;
		const tags = Array.isArray(record.tags) ? record.tags.filter((tag): tag is string => typeof tag === 'string') : undefined;
		const embedding = Array.isArray(record.embedding)
			? record.embedding.filter((value): value is number => typeof value === 'number')
			: undefined;
		const context = parseMemoryContext(record.context);
		if (
			typeof record.matchId === 'string' &&
			typeof record.round === 'number' &&
			(record.event === 'death' || record.event === 'victory' || record.event === 'note' || record.event === 'lesson') &&
			typeof record.content === 'string' &&
			typeof record.createdAt === 'string'
		) {
			entries.push({
				matchId: record.matchId,
				round: record.round,
				event: record.event,
				content: record.content,
				createdAt: record.createdAt,
				tags,
				embedding,
				context
			});
		}
	}
	return entries;
}

function trimMemory(entries: UnitMemoryEntry[]): UnitMemoryEntry[] {
	let trimmed = trimMemoryByRelevance(entries, MAX_ENTRIES);
	let totalChars = trimmed.reduce((sum, e) => sum + e.content.length, 0);
	while (totalChars > MAX_CHARS && trimmed.length > 1) {
		const removableIndex = pickLowestRelevanceIndex(trimmed);
		totalChars -= trimmed[removableIndex].content.length;
		trimmed.splice(removableIndex, 1);
	}
	return trimmed;
}

export function trimMemoryByRelevance(entries: UnitMemoryEntry[], limit: number = MAX_ENTRIES): UnitMemoryEntry[] {
	if (entries.length <= limit) return [...entries];
	const scored = entries.map((entry, index) => ({
		entry,
		index,
		score: scoreEntry(entry)
	}));
	const keep = scored
		.sort((a, b) => b.score - a.score || b.index - a.index)
		.slice(0, limit)
		.sort((a, b) => a.index - b.index)
		.map((row) => row.entry);
	return keep;
}

function scoreEntry(entry: UnitMemoryEntry): number {
	const eventWeight = entry.event === 'lesson' ? 4 : entry.event === 'death' ? 3 : entry.event === 'victory' ? 2 : 1;
	const recencyWeight = Date.parse(entry.createdAt) / 1_000_000_000_000;
	const tagWeight = (entry.tags ?? []).reduce((sum, tag) => {
		const normalized = tag.toLowerCase();
		return sum + (normalized.includes('death') || normalized.includes('lesson') ? 0.5 : 0.1);
	}, 0);
	return eventWeight + tagWeight + recencyWeight;
}

function pickLowestRelevanceIndex(entries: UnitMemoryEntry[]): number {
	let lowestIndex = 0;
	let lowestScore = Number.POSITIVE_INFINITY;
	for (let i = 0; i < entries.length; i++) {
		const entry = entries[i];
		const protectionBoost = entry.event === 'lesson' || entry.event === 'death' ? 2 : 0;
		const score = scoreEntry(entry) + protectionBoost;
		if (score < lowestScore) {
			lowestScore = score;
			lowestIndex = i;
		}
	}
	return lowestIndex;
}

function parseMemoryContext(value: unknown): UnitMemoryEntry['context'] | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const context = value as Record<string, unknown>;
	const enemyComp = typeof context.enemyComp === 'string' ? context.enemyComp : undefined;
	const mapShape = typeof context.mapShape === 'string' ? context.mapShape : undefined;
	const matchType = typeof context.matchType === 'string' ? context.matchType : undefined;
	if (!enemyComp && !mapShape && !matchType) return undefined;
	return { enemyComp, mapShape, matchType };
}
