// Computes lightweight deterministic embeddings and relevance ranking for tactical memory recall.
// Builds query context from live state with tags, recency, and topology.
import type { GameState, UnitMemoryEntry } from '$lib/types/game.js';
import { oppositeTeam } from '$lib/types/game.js';

const EMBEDDING_SIZE = 64;

export function embedText(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_SIZE).fill(0);
  for (const token of tokenize(text)) {
    const indexA = hashToken(token, 17) % EMBEDDING_SIZE;
    const indexB = hashToken(token, 31) % EMBEDDING_SIZE;
    vector[indexA] += 1;
    vector[indexB] += 0.5;
  }
  return normalizeVector(vector);
}

export function scoreSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length) return 0;
  const size = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < size; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function retrieveRelevantMemories(
  entries: UnitMemoryEntry[],
  query: string,
  preferredTags: string[],
  limit: number
): UnitMemoryEntry[] {
  if (!entries.length || limit <= 0) return [];
  const queryEmbedding = embedText(query);
  const normalizedTags = new Set(preferredTags.map(normalizeTag));

  const ranked = entries
    .map((entry, index) => {
      const entryEmbedding = entry.embedding?.length
        ? normalizeVector(entry.embedding)
        : embedText(buildEntryText(entry));
      const similarity = scoreSimilarity(entryEmbedding, queryEmbedding);
      const tagBoost = (entry.tags ?? []).reduce(
        (boost, tag) => boost + (normalizedTags.has(normalizeTag(tag)) ? 0.08 : 0),
        0
      );
      return {
        entry,
        index,
        score: similarity + Math.min(tagBoost, 0.32),
        recency: toTimestamp(entry.createdAt)
      };
    })
    .sort((a, b) => {
      const byScore = b.score - a.score;
      if (Math.abs(byScore) > 0.0001) return byScore;
      const byRecency = b.recency - a.recency;
      if (byRecency !== 0) return byRecency;
      return b.index - a.index;
    });

  return ranked.slice(0, limit).map((row) => row.entry);
}

export function buildMemoryQueryContext(unitId: string, state: GameState): string {
  const unit = state.units.get(unitId);
  if (!unit) return `Unit:${unitId} Round:${state.round}`;
  const enemyTeam = oppositeTeam(unit.team);
  const aliveEnemies = [...state.units.values()].filter((u) => u.team === enemyTeam && u.alive);
  const enemyComp = aliveEnemies.reduce<Record<string, number>>((acc, enemy) => {
    acc[enemy.unitClass] = (acc[enemy.unitClass] ?? 0) + 1;
    return acc;
  }, {});
  const enemyCompText = Object.entries(enemyComp)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([unitClass, count]) => `${unitClass}:${count}`)
    .join(',');
  const mapShape = `${state.map.width}x${state.map.height}-${inferLaneShape(state)}`;
  const matchType = inferMatchType(state.matchId);
  const latestEvents = (state.recentEvents.get(unit.id) ?? []).slice(-3).join(' | ');
  const objective = state.teamObjectives.get(unit.team) ?? '';
  const strategyStyle = state.strategyProfiles.get(unit.team)?.style ?? 'unknown';

  return [
    `unit:${unit.unitClass}`,
    `hp:${unit.hp}/${unit.maxHp}`,
    `pos:${unit.position[0]},${unit.position[1]}`,
    `round:${state.round}`,
    `team:${unit.team}`,
    `enemy_comp:${enemyCompText || 'unknown'}`,
    `map_shape:${mapShape}`,
    `match_type:${matchType}`,
    `strategy_style:${strategyStyle}`,
    `objective:${objective}`,
    `recent:${latestEvents}`
  ]
    .filter(Boolean)
    .join(' | ');
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((token) => token.length > 1)
    .slice(0, 512);
}

function hashToken(token: string, seed: number): number {
  let hash = seed;
  for (let i = 0; i < token.length; i++) {
    hash = (hash * 33) ^ token.charCodeAt(i);
  }
  return Math.abs(hash);
}

function normalizeVector(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  if (norm === 0) return vector;
  const scale = Math.sqrt(norm);
  return vector.map((value) => value / scale);
}

function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

function toTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function buildEntryText(entry: UnitMemoryEntry): string {
  const context = entry.context
    ? [entry.context.enemyComp, entry.context.mapShape, entry.context.matchType].filter(Boolean).join(' ')
    : '';
  return [entry.event, entry.content, ...(entry.tags ?? []), context].join(' ');
}

function inferLaneShape(state: GameState): string {
  const dx = state.map.towerB[0] - state.map.towerA[0];
  const dy = state.map.towerB[1] - state.map.towerA[1];
  if (Math.abs(dx) > Math.abs(dy) * 1.5) return 'horizontal';
  if (Math.abs(dy) > Math.abs(dx) * 1.5) return 'vertical';
  return 'diagonal';
}

function inferMatchType(matchId: string): string {
  const id = matchId.toLowerCase();
  if (id.includes('tutorial')) return 'tutorial';
  if (id.includes('test')) return 'test';
  if (id.includes('quick')) return 'quick_play';
  return 'ranked';
}
