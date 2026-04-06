import type { UnitClass, ReasoningEffort } from './game.js';

export type LoadoutUnit = {
	readonly slotIndex: number;
	readonly unitClass: UnitClass;
	readonly name: string;
	readonly prompt: string;
	readonly maxTokens: number;
};

export type Loadout = {
	readonly id: string;
	readonly name: string;
	readonly isLastUsed: boolean;
	readonly model: string;
	readonly reasoningEffort?: ReasoningEffort;
	readonly units: readonly LoadoutUnit[];
	readonly createdAt: string;
	readonly updatedAt: string;
};

export type CreateLoadoutRequest = {
	readonly name: string;
	readonly model: string;
	readonly reasoningEffort?: ReasoningEffort;
	readonly units: readonly LoadoutUnit[];
};

export type UpdateLoadoutRequest = {
	readonly name?: string;
	readonly model?: string;
	readonly reasoningEffort?: ReasoningEffort;
	readonly units?: readonly LoadoutUnit[];
};
