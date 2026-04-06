// Defines animation payload types for client battle rendering state transitions.
// Centralizes default animation durations used across visual update sequences globally.
import type { Position } from './game.js';

export type GameAnimation =
	| MoveAnimation
	| AttackAnimation
	| AbilityAnimation
	| DeathAnimation
	| WaitAnimation
	| RoundTransitionAnimation
	| TowerDamageAnimation;

export type MoveAnimation = {
	readonly kind: 'move';
	readonly unitId: string;
	readonly path: readonly Position[];
	readonly durationMs: number;
};

export type AttackAnimation = {
	readonly kind: 'attack';
	readonly attackerId: string;
	readonly targetId: string;
	readonly damage: number;
	readonly targetDied: boolean;
	readonly durationMs: number;
};

export type AbilityAnimation = {
	readonly kind: 'ability';
	readonly unitId: string;
	readonly abilityType: 'defend' | 'pierce' | 'rain' | 'heal' | 'reveal';
	readonly data: AbilityAnimationData;
	readonly durationMs: number;
};

export type AbilityAnimationData =
	| { readonly type: 'defend'; readonly targetAllyId: string }
	| {
		readonly type: 'pierce';
		readonly path: readonly Position[];
		readonly hitEnemyId?: string;
		readonly damage?: number;
	}
	| {
		readonly type: 'rain';
		readonly targetTile: Position;
		readonly hitUnitIds: readonly string[];
	}
	| {
		readonly type: 'heal';
		readonly targetAllyId: string;
		readonly healAmount: number;
	}
	| {
		readonly type: 'reveal';
		readonly revealedPositions: readonly Position[];
	};

export type DeathAnimation = {
	readonly kind: 'death';
	readonly unitId: string;
	readonly position: Position;
	readonly durationMs: number;
};

export type WaitAnimation = {
	readonly kind: 'wait';
	readonly unitId: string;
	readonly durationMs: number;
};

export type RoundTransitionAnimation = {
	readonly kind: 'roundTransition';
	readonly round: number;
	readonly durationMs: number;
};

export type TowerDamageAnimation = {
	readonly kind: 'towerDamage';
	readonly tower: 'A' | 'B';
	readonly damage: number;
	readonly hpAfter: number;
	readonly durationMs: number;
};

export const ANIMATION_DURATIONS = {
	move: 400,
	attack: 300,
	ability: 500,
	death: 600,
	wait: 200,
	roundTransition: 800,
	towerDamage: 400
} as const;
