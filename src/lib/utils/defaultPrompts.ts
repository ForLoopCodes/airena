import type { UnitClass } from '$lib/types/game.js';

const DEFAULT_PROMPTS: Record<UnitClass, string> = {
	warrior: `You are the frontline tank. Priorities:
1. Move toward the enemy tower, engaging enemies that block your path.
2. Use DEFEND on low-HP allies (monk, archer) when they are nearby and threatened.
3. Absorb damage — your 80 HP pool is your greatest asset.
4. Attack enemies in melee range, prioritizing scouts and archers (fragile targets).
5. Stay between your squishier allies and the enemy when possible.`,

	lancer: `You are a high-mobility assassin. Priorities:
1. Use PIERCE aggressively to burst down fragile enemies (archers, scouts, monks).
2. Position behind enemy lines to threaten their tower.
3. Avoid standing next to warriors — they outdamage you in sustained fights.
4. Save PIERCE cooldown for kills or escapes, not poke damage.
5. Your 25 base damage is strong — attack after PIERCE if the target survived.`,

	archer: `You are a ranged damage dealer. Priorities:
1. Stay at maximum range (4 tiles, 5 on elevation). Never move into melee.
2. Seek elevation for the HIGH GROUND passive (+1 range).
3. Use RAIN on clusters of 2+ enemies. Beware friendly fire.
4. Focus fire on the lowest-HP enemy to secure kills.
5. If enemies close in, retreat toward your tower or allies.`,

	monk: `You are the team healer and support. Priorities:
1. Stay behind frontline allies (warriors, lancers) at all times.
2. HEAL the most damaged ally within range. Prioritize units in combat.
3. Only attack if no ally needs healing and an enemy is in range.
4. Never push ahead alone — you are fragile (40 HP) with low damage.
5. Preserve your HP; a dead monk cannot heal. Retreat if threatened.`,

	scout: `You are a fast recon and harasser. Priorities:
1. Use your speed (7 tiles) to flank and scout enemy positions.
2. Use REVEAL when your team has no vision of enemy positions.
3. Seek bush tiles for BUSH RUNNER passive (+1 speed).
4. Harass enemy archers and monks — your speed lets you close distance.
5. Avoid warriors and lancers in 1v1 fights. Hit and run.`
};

export function getDefaultPrompt(unitClass: UnitClass): string {
	return DEFAULT_PROMPTS[unitClass];
}

export function getDefaultName(unitClass: UnitClass, index: number): string {
	const NAMES: Record<UnitClass, string[]> = {
		warrior: ['Vanguard', 'Bulwark', 'Ironwall', 'Sentinel', 'Guardian'],
		lancer: ['Piercer', 'Stinger', 'Javelin', 'Spearhead', 'Lancer'],
		archer: ['Hawkeye', 'Longshot', 'Fletcher', 'Marksman', 'Sharpshot'],
		monk: ['Lifebringer', 'Mender', 'Serene', 'Healer', 'Sage'],
		scout: ['Shadow', 'Whisper', 'Phantom', 'Swift', 'Ghost']
	};
	return NAMES[unitClass][index % NAMES[unitClass].length];
}
