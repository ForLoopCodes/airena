// Persists match lesson summaries and retrieves relevant history by tactical filters.
// Supports lightweight scoring across enemy composition, map shape, and match type.
import { supabaseAdmin } from '$lib/server/supabase.js';

export type MatchSummaryFilters = {
  readonly matchType?: string;
  readonly enemyComp?: string;
  readonly mapShape?: string;
};

export type MatchLessonSummary = {
  readonly id: number;
  readonly teamKey: string;
  readonly matchId: string;
  readonly matchType: string;
  readonly enemyComp: string;
  readonly mapShape: string;
  readonly summary: string;
  readonly createdAt: string;
};

export async function persistMatchSummary(
  teamKey: string,
  matchId: string,
  matchType: string,
  enemyComp: string,
  mapShape: string,
  summary: string
): Promise<void> {
  if (!summary.trim()) return;
  const { error } = await supabaseAdmin.from('match_lesson_summaries').insert({
    team_key: teamKey,
    match_id: matchId,
    match_type: matchType,
    enemy_comp: enemyComp,
    map_shape: mapShape,
    summary: summary.trim().slice(0, 1200)
  });
  if (error) console.error('Failed to persist match lesson summary:', error);
}

export async function loadRelevantMatchSummaries(
  teamKey: string,
  filters: MatchSummaryFilters,
  limit: number
): Promise<MatchLessonSummary[]> {
  if (limit <= 0) return [];
  const { data, error } = await supabaseAdmin
    .from('match_lesson_summaries')
    .select('id,team_key,match_id,match_type,enemy_comp,map_shape,summary,created_at')
    .eq('team_key', teamKey)
    .order('created_at', { ascending: false })
    .limit(Math.max(limit * 6, 18));
  if (error) {
    console.error('Failed to load relevant match summaries:', error);
    return [];
  }
  const rows = (data ?? []).map((row) => ({
    id: row.id,
    teamKey: row.team_key,
    matchId: row.match_id,
    matchType: row.match_type,
    enemyComp: row.enemy_comp,
    mapShape: row.map_shape,
    summary: row.summary,
    createdAt: row.created_at
  } satisfies MatchLessonSummary));
  return rows
    .map((row, index) => ({ row, index, score: scoreSummary(row, filters) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((item) => item.row);
}

function scoreSummary(row: MatchLessonSummary, filters: MatchSummaryFilters): number {
  let score = Date.parse(row.createdAt) / 1_000_000_000_000;
  if (filters.matchType && row.matchType === filters.matchType) score += 2.5;
  if (filters.enemyComp && row.enemyComp === filters.enemyComp) score += 2;
  if (filters.mapShape && row.mapShape === filters.mapShape) score += 1.5;
  if (filters.enemyComp && row.enemyComp.includes(filters.enemyComp.split(',')[0] ?? '')) score += 0.2;
  return score;
}
