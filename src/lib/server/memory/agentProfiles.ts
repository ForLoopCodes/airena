import type { GameState, MutableUnit } from '$lib/types/game.js';
import type { TurnResolveEvent } from '$lib/types/protocol.js';
import { supabaseAdmin } from '$lib/server/supabase.js';

export type AgentProfile = {
  slotId: string;
  aggression: number;
  survival: number;
  objectiveFocus: number;
  updatedAt: string;
};

export function buildProfiles(state: GameState): AgentProfile[] {
  const profiles: AgentProfile[] = [];
  for (const unit of state.units.values()) {
    const slotId = state.unitSlotMapping.get(unit.id);
    if (!slotId) continue;
    profiles.push(buildProfileForUnit(state, unit, slotId));
  }
  return profiles;
}

export async function persistProfiles(profiles: AgentProfile[]): Promise<void> {
  if (!profiles.length) return;
  const { error } = await supabaseAdmin.from('agent_profiles').upsert(
    profiles.map((p) => ({
      slot_id: p.slotId,
      aggression: p.aggression,
      survival: p.survival,
      objective_focus: p.objectiveFocus,
      updated_at: p.updatedAt
    })),
    { onConflict: 'slot_id' }
  );
  if (error) console.error('Failed to persist agent profiles:', error);
}

function buildProfileForUnit(state: GameState, unit: MutableUnit, slotId: string): AgentProfile {
  const turns = state.eventLog
    .filter((e) => e.payload.type === 'turnResolve' && e.payload.unitId === unit.id)
    .map((e) => e.payload as TurnResolveEvent);
  const attackTurns = turns.filter((t) => t.action.kind === 'attack' || t.action.kind === 'pierce' || t.action.kind === 'rain').length;
  const objectiveTurns = turns.filter((t) => t.action.kind === 'attack' && t.action.targetId.startsWith('tower_')).length;
  const total = Math.max(turns.length, 1);
  return {
    slotId,
    aggression: Math.round((attackTurns / total) * 100),
    survival: unit.alive ? Math.round((unit.hp / unit.maxHp) * 100) : 0,
    objectiveFocus: Math.round((objectiveTurns / total) * 100),
    updatedAt: new Date().toISOString()
  };
}
