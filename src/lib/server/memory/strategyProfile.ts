// Loads and persists per-team strategy profiles for long-horizon prompt conditioning.
// Derives aggro, defensive, or balanced style with concise notes from matches.
import type { GameState, Team, TeamStrategyProfile } from '$lib/types/game.js';
import type { TurnResolveEvent } from '$lib/types/protocol.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export async function loadStrategyProfile(teamKey: string): Promise<TeamStrategyProfile> {
  const { data, error } = await supabaseAdmin
    .from('team_strategy_profiles')
    .select('profile')
    .eq('team_key', teamKey)
    .maybeSingle();
  if (error) {
    console.error('Failed to load team strategy profile:', error);
    return { style: 'balanced', notes: [] };
  }
  return parseStrategyProfile(data?.profile);
}

export async function persistStrategyProfile(teamKey: string, profile: TeamStrategyProfile): Promise<void> {
  const { error } = await supabaseAdmin
    .from('team_strategy_profiles')
    .upsert({
      team_key: teamKey,
      profile: { style: profile.style, notes: profile.notes.slice(-12) },
      updated_at: new Date().toISOString()
    }, { onConflict: 'team_key' });
  if (error) {
    console.error('Failed to persist team strategy profile:', error);
  }
}

export function deriveStrategyProfile(state: GameState, team: Team): TeamStrategyProfile {
  const teamTurns = state.eventLog
    .filter((event) => event.payload.type === 'turnResolve')
    .map((event) => event.payload as TurnResolveEvent)
    .filter((event) => state.units.get(event.unitId)?.team === team);
  const totalTurns = Math.max(teamTurns.length, 1);
  const offensiveTurns = teamTurns.filter((turn) => turn.action.kind === 'attack' || turn.action.kind === 'pierce' || turn.action.kind === 'rain').length;
  const defensiveTurns = teamTurns.filter((turn) => turn.action.kind === 'defend' || turn.action.kind === 'heal' || turn.action.kind === 'wait').length;
  const towerPressureTurns = teamTurns.filter((turn) => turn.action.kind === 'attack' && turn.action.targetId.startsWith('tower_')).length;
  const offensiveRate = offensiveTurns / totalTurns;
  const defensiveRate = defensiveTurns / totalTurns;
  const towerPressureRate = towerPressureTurns / totalTurns;
  const style = offensiveRate >= 0.58 || towerPressureRate >= 0.3
    ? 'aggro'
    : defensiveRate >= 0.5
      ? 'defensive'
      : 'balanced';
  const notes = [
    `Offense ${Math.round(offensiveRate * 100)}% across ${teamTurns.length} turns.`,
    `Defense ${Math.round(defensiveRate * 100)}% with tower pressure ${Math.round(towerPressureRate * 100)}%.`,
    ...(state.crossGameLessons.get(team) ?? []).slice(-5)
  ];
  return { style, notes: notes.slice(-8) };
}

function parseStrategyProfile(value: unknown): TeamStrategyProfile {
  if (!value || typeof value !== 'object') return { style: 'balanced', notes: [] };
  const profile = value as Record<string, unknown>;
  const style = typeof profile.style === 'string' ? profile.style : 'balanced';
  const notes = Array.isArray(profile.notes)
    ? profile.notes.filter((note): note is string => typeof note === 'string')
    : [];
  return { style, notes };
}
