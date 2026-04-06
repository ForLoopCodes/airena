import type {
	EventEnvelope,
	ServerEvent,
	MatchInitEvent,
	RoundStartEvent,
	TurnStartEvent,
	TurnResolveEvent,
	UnitDeathEvent,
	TowerDamageEvent,
	VisibilityUpdateEvent,
	CooldownUpdateEvent,
	RoundEndEvent,
	MatchEndEvent,
	PromptRevealEvent,
	StateSnapshotEvent
} from '$lib/types/protocol.js';
import type { ClientUnit, TowerState, Position, Team, MapState } from '$lib/types/game.js';
import type { GameAnimation } from '$lib/types/animation.js';
import { ANIMATION_DURATIONS } from '$lib/types/animation.js';
import { positionKey } from '$lib/types/game.js';

export type MatchPhase = 'connecting' | 'lobby' | 'running' | 'finished';

export type DisplayEvent = {
	readonly sequenceId: number;
	readonly timestamp: number;
	readonly text: string;
	readonly type: 'action' | 'death' | 'ability' | 'round' | 'system';
};

export type QueuedAnimation = {
	readonly animation: GameAnimation;
	readonly onComplete?: () => void;
};

export type ViewerRole = 'playerA' | 'playerB' | 'spectator';

export type UnitTurnInfo = {
	readonly lastAction: string;
	readonly lastThinking: string | null;
	readonly lastRawResponse: string | null;
	readonly wasInvalid: boolean;
	readonly model: string;
	readonly responseTimeMs: number;
	readonly reasoningTokens?: number;
	readonly tokensUsed?: number;
};

export function createMatchState() {
	let phase = $state<MatchPhase>('connecting');
	let viewerRole = $state<ViewerRole>('spectator');
	let map = $state<MapState | null>(null);
	let currentRound = $state(0);
	let maxRounds = $state(10);
	let matchSeed = $state(0);
	let units = $state(new Map<string, ClientUnit>());
	let towerA = $state<TowerState>({ position: [0, 0], hp: 100 });
	let towerB = $state<TowerState>({ position: [0, 0], hp: 100 });
	let visibleTiles = $state(new Set<string>());
	let animationQueue = $state<QueuedAnimation[]>([]);
	let isAnimating = $state(false);
	let eventLog = $state<DisplayEvent[]>([]);
	let turnOrder = $state<string[]>([]);
	let activeUnitId = $state<string | null>(null);
	let winner = $state<Team | 'draw' | null>(null);
	let winCondition = $state<string | null>(null);
	let efficiencyA = $state(0);
	let efficiencyB = $state(0);
	let revealedPrompts = $state<Record<string, string>>({});
	let moneymatchResult = $state<{
		betAmountLamports: number;
		totalPotLamports: number;
		winnerPayoutLamports: number;
		devFeeLamports: number;
		payoutTxSignature: string | null;
	} | null>(null);
	let playbackSpeed = $state(1);
	let lastSequenceId = $state(0);
	let unitTurnData = $state(new Map<string, UnitTurnInfo>());
	let selectedUnitId = $state<string | null>(null);

	// Derived state
	let fogEnabled = $derived(viewerRole !== 'spectator');
	let aliveUnitsA = $derived([...units.values()].filter((u) => u.team === 'A' && u.alive));
	let aliveUnitsB = $derived([...units.values()].filter((u) => u.team === 'B' && u.alive));
	let isMatchOver = $derived(phase === 'finished');

	function processEvent(envelope: EventEnvelope): void {
		lastSequenceId = envelope.sequenceId;
		const event = envelope.payload;

		switch (event.type) {
			case 'matchInit':
				handleMatchInit(event);
				break;
			case 'roundStart':
				handleRoundStart(event);
				break;
			case 'turnStart':
				handleTurnStart(event);
				break;
			case 'turnResolve':
				handleTurnResolve(event);
				break;
			case 'unitDeath':
				handleUnitDeath(event);
				break;
			case 'towerDamage':
				handleTowerDamage(event);
				break;
			case 'visibilityUpdate':
				handleVisibilityUpdate(event);
				break;
			case 'cooldownUpdate':
				handleCooldownUpdate(event);
				break;
			case 'roundEnd':
				handleRoundEnd(event);
				break;
			case 'matchEnd':
				handleMatchEnd(event);
				break;
			case 'promptReveal':
				handlePromptReveal(event);
				break;
			case 'stateSnapshot':
				handleStateSnapshot(event);
				break;
			case 'heartbeat':
				// No-op for state
				break;
		}
	}

	function handleMatchInit(event: MatchInitEvent): void {
		phase = 'running';
		viewerRole = event.viewerRole;
		map = event.map;
		matchSeed = event.matchSeed;
		maxRounds = event.maxRounds;
		turnOrder = [...event.turnOrder];

		towerA = { position: event.towerA.position, hp: event.towerA.hp };
		towerB = { position: event.towerB.position, hp: event.towerB.hp };

		const newUnits = new Map<string, ClientUnit>();
		for (const u of [...event.unitsA, ...event.unitsB]) {
			newUnits.set(u.id, u);
		}
		units = newUnits;

		addDisplayEvent('Match started!', 'system');
	}

	function handleRoundStart(event: RoundStartEvent): void {
		currentRound = event.round;
		turnOrder = [...event.turnOrder];
		addDisplayEvent(`Round ${event.round}`, 'round');

		animationQueue.push({
			animation: {
				kind: 'roundTransition',
				round: event.round,
				durationMs: ANIMATION_DURATIONS.roundTransition
			}
		});
	}

	function handleTurnStart(event: TurnStartEvent): void {
		activeUnitId = event.unitId;
	}

	function handleTurnResolve(event: TurnResolveEvent): void {
		const action = event.action;

		switch (action.kind) {
			case 'move': {
				const moveTo = action.to;
				animationQueue.push({
					animation: {
						kind: 'move',
						unitId: event.unitId,
						path: [...action.path],
						durationMs: ANIMATION_DURATIONS.move
					},
					onComplete: () => {
						const unit = units.get(event.unitId);
						if (unit) {
							const updated = new Map(units);
							updated.set(event.unitId, { ...unit, position: moveTo });
							units = updated;
						}
					}
				});
				addDisplayEvent(`${event.unitId} moved to [${action.to[0]},${action.to[1]}]`, 'action');
				break;
			}
			case 'attack': {
				const targetId = action.actualTargetId ?? action.targetId;
				if (!targetId.startsWith('tower_')) {
					const target = units.get(targetId);
					if (target) {
						const updated = new Map(units);
						updated.set(targetId, { ...target, hp: action.targetHpAfter });
						units = updated;
					}
				}
				animationQueue.push({
					animation: {
						kind: 'attack',
						attackerId: event.unitId,
						targetId,
						damage: action.damage,
						targetDied: action.targetDied,
						durationMs: ANIMATION_DURATIONS.attack
					}
				});
				addDisplayEvent(
					`${event.unitId} attacks ${targetId} for ${action.damage} damage`,
					'action'
				);
				break;
			}
			case 'defend':
				animationQueue.push({
					animation: {
						kind: 'ability',
						unitId: event.unitId,
						abilityType: 'defend',
						data: { type: 'defend', targetAllyId: action.targetAllyId },
						durationMs: ANIMATION_DURATIONS.ability
					}
				});
				addDisplayEvent(`${event.unitId} defends ${action.targetAllyId}`, 'ability');
				break;
			case 'pierce': {
				const pierceTo = action.to;
				if (action.hitEnemy && action.hitEnemyId) {
					const target = units.get(action.hitEnemyId);
					if (target && action.targetHpAfter !== undefined) {
						const updated = new Map(units);
						updated.set(action.hitEnemyId, { ...target, hp: action.targetHpAfter });
						units = updated;
					}
				}
				animationQueue.push({
					animation: {
						kind: 'ability',
						unitId: event.unitId,
						abilityType: 'pierce',
						data: {
							type: 'pierce',
							path: [...action.path],
							hitEnemyId: action.hitEnemyId,
							damage: action.damage
						},
						durationMs: ANIMATION_DURATIONS.ability
					},
					onComplete: () => {
						const unit = units.get(event.unitId);
						if (unit) {
							const updated = new Map(units);
							updated.set(event.unitId, { ...unit, position: pierceTo });
							units = updated;
						}
					}
				});
				if (action.hitEnemy) {
					addDisplayEvent(
						`${event.unitId} pierces ${action.hitEnemyId} for ${action.damage} damage`,
						'ability'
					);
				}
				break;
			}
			case 'rain': {
				const updated = new Map(units);
				for (const hit of action.hits) {
					if (!hit.targetId.startsWith('tower_')) {
						const target = updated.get(hit.targetId);
						if (target) {
							updated.set(hit.targetId, { ...target, hp: hit.hpAfter });
						}
					}
				}
				units = updated;
				animationQueue.push({
					animation: {
						kind: 'ability',
						unitId: event.unitId,
						abilityType: 'rain',
						data: {
							type: 'rain',
							targetTile: action.targetTile,
							hitUnitIds: action.hits.map((h) => h.targetId)
						},
						durationMs: ANIMATION_DURATIONS.ability
					}
				});
				addDisplayEvent(
					`${event.unitId} uses RAIN hitting ${action.hits.length} targets`,
					'ability'
				);
				break;
			}
			case 'heal': {
				const target = units.get(action.targetAllyId);
				if (target) {
					const updated = new Map(units);
					updated.set(action.targetAllyId, { ...target, hp: action.targetHpAfter });
					units = updated;
				}
				animationQueue.push({
					animation: {
						kind: 'ability',
						unitId: event.unitId,
						abilityType: 'heal',
						data: {
							type: 'heal',
							targetAllyId: action.targetAllyId,
							healAmount: action.healAmount
						},
						durationMs: ANIMATION_DURATIONS.ability
					}
				});
				addDisplayEvent(
					`${event.unitId} heals ${action.targetAllyId} for ${action.healAmount}`,
					'ability'
				);
				break;
			}
			case 'reveal':
				animationQueue.push({
					animation: {
						kind: 'ability',
						unitId: event.unitId,
						abilityType: 'reveal',
						data: {
							type: 'reveal',
							revealedPositions: action.revealedEnemies.map((e) => e.position)
						},
						durationMs: ANIMATION_DURATIONS.ability
					}
				});
				addDisplayEvent(
					`${event.unitId} reveals ${action.revealedEnemies.length} enemies`,
					'ability'
				);
				break;
			case 'wait':
				animationQueue.push({
					animation: {
						kind: 'wait',
						unitId: event.unitId,
						durationMs: ANIMATION_DURATIONS.wait
					}
				});
				if (action.reason === 'intentional') {
					addDisplayEvent(`${event.unitId} waits`, 'action');
				} else {
					addDisplayEvent(`${event.unitId} forced to wait (${action.reason})`, 'action');
				}
				break;
		}

		// Store per-unit turn data for inspection
		const actionSummary = describeAction(event);
		const newData = new Map(unitTurnData);
		newData.set(event.unitId, {
			lastAction: actionSummary,
			lastThinking: event.thinkingContent ?? null,
			lastRawResponse: event.rawLlmResponse ?? null,
			wasInvalid: event.wasInvalid,
			model: event.model,
			responseTimeMs: event.llmResponseTimeMs,
			reasoningTokens: event.reasoningTokens,
			tokensUsed: event.tokensUsed
		});
		unitTurnData = newData;
	}

	function handleUnitDeath(event: UnitDeathEvent): void {
		animationQueue.push({
			animation: {
				kind: 'death',
				unitId: event.unitId,
				position: event.position,
				durationMs: ANIMATION_DURATIONS.death
			},
			onComplete: () => {
				const unit = units.get(event.unitId);
				if (unit) {
					const updated = new Map(units);
					updated.set(event.unitId, { ...unit, alive: false, hp: 0 });
					units = updated;
				}
			}
		});
		addDisplayEvent(`${event.unitId} was killed`, 'death');
	}

	function handleTowerDamage(event: TowerDamageEvent): void {
		if (event.tower === 'A') {
			towerA = { ...towerA, hp: event.hpAfter };
		} else {
			towerB = { ...towerB, hp: event.hpAfter };
		}
		animationQueue.push({
			animation: {
				kind: 'towerDamage',
				tower: event.tower,
				damage: event.damage,
				hpAfter: event.hpAfter,
				durationMs: ANIMATION_DURATIONS.towerDamage
			}
		});
	}

	function handleVisibilityUpdate(event: VisibilityUpdateEvent): void {
		if (fogEnabled) {
			visibleTiles = new Set(event.visibleTiles.map(positionKey));
		}
	}

	function handleCooldownUpdate(event: CooldownUpdateEvent): void {
		const unit = units.get(event.unitId);
		if (unit) {
			const updated = new Map(units);
			updated.set(event.unitId, { ...unit, cooldownRemaining: event.cooldownRemaining });
			units = updated;
		}
	}

	function handleRoundEnd(event: RoundEndEvent): void {
		towerA = { ...towerA, hp: event.towerAHp };
		towerB = { ...towerB, hp: event.towerBHp };
		activeUnitId = null;
	}

	function handleMatchEnd(event: MatchEndEvent): void {
		phase = 'finished';
		winner = event.winner;
		winCondition = event.winCondition;
		efficiencyA = event.efficiencyA;
		efficiencyB = event.efficiencyB;
		moneymatchResult = event.moneymatch ?? null;
		addDisplayEvent(
			event.winner === 'draw'
				? 'Match ended in a draw!'
				: `Team ${event.winner} wins! (${event.winCondition})`,
			'system'
		);
	}

	function handlePromptReveal(event: PromptRevealEvent): void {
		revealedPrompts = event.prompts;
	}

	function handleStateSnapshot(event: StateSnapshotEvent): void {
		// Apply snapshot instantly (no animations)
		currentRound = event.round;
		viewerRole = event.viewerRole;
		map = event.map;
		towerA = { position: event.towerA.position, hp: event.towerA.hp };
		towerB = { position: event.towerB.position, hp: event.towerB.hp };
		winner = event.winner;

		const newUnits = new Map<string, ClientUnit>();
		for (const u of event.units) {
			newUnits.set(u.id, u);
		}
		units = newUnits;

		if (event.winner) {
			phase = 'finished';
		} else {
			phase = 'running';
		}
	}

	function skipToCurrentState(snapshot: StateSnapshotEvent): void {
		handleStateSnapshot(snapshot);
		animationQueue = [];
		isAnimating = false;
	}

	function describeAction(event: TurnResolveEvent): string {
		const a = event.action;
		switch (a.kind) {
			case 'move':
				return `Move to [${a.to[0]},${a.to[1]}]`;
			case 'attack':
				return `Attack ${a.actualTargetId ?? a.targetId} for ${a.damage} dmg`;
			case 'defend':
				return `Defend ${a.targetAllyId}`;
			case 'pierce':
				return a.hitEnemy ? `Pierce ${a.hitEnemyId} for ${a.damage} dmg` : 'Pierce (missed)';
			case 'rain':
				return `Rain at [${a.targetTile[0]},${a.targetTile[1]}] (${a.hits.length} hits)`;
			case 'heal':
				return `Heal ${a.targetAllyId} for ${a.healAmount}`;
			case 'reveal':
				return `Reveal (${a.revealedEnemies.length} enemies)`;
			case 'wait':
				return a.reason === 'intentional' ? 'Wait' : `Forced wait (${a.reason})`;
		}
	}

	function selectUnit(id: string | null): void {
		selectedUnitId = id;
	}

	function addDisplayEvent(text: string, type: DisplayEvent['type']): void {
		eventLog = [
			...eventLog,
			{
				sequenceId: lastSequenceId,
				timestamp: Date.now(),
				text,
				type
			}
		];
		// Keep only last 100 events in the display log
		if (eventLog.length > 100) {
			eventLog = eventLog.slice(-100);
		}
	}

	function reset(): void {
		phase = 'connecting';
		viewerRole = 'spectator';
		map = null;
		currentRound = 0;
		maxRounds = 10;
		matchSeed = 0;
		units = new Map();
		towerA = { position: [0, 0], hp: 100 };
		towerB = { position: [0, 0], hp: 100 };
		visibleTiles = new Set();
		animationQueue = [];
		isAnimating = false;
		eventLog = [];
		turnOrder = [];
		activeUnitId = null;
		winner = null;
		winCondition = null;
		efficiencyA = 0;
		efficiencyB = 0;
		revealedPrompts = {};
		moneymatchResult = null;
		playbackSpeed = 1;
		lastSequenceId = 0;
		unitTurnData = new Map();
		selectedUnitId = null;
	}

	function setPlaybackSpeed(speed: number): void {
		playbackSpeed = speed;
	}

	function popNextAnimation(): QueuedAnimation | null {
		if (isAnimating || animationQueue.length === 0) return null;

		isAnimating = true;
		const queued = animationQueue.shift()!;
		animationQueue = [...animationQueue]; // Trigger reactivity
		return queued;
	}

	function completeCurrentAnimation(queued: QueuedAnimation): void {
		queued.onComplete?.();
		isAnimating = false;
	}

	// Backward-compat no-op: animation controller drives the queue now
	function processNextAnimation(): void {
		// No-op — the animation controller calls popNextAnimation / completeCurrentAnimation
	}

	return {
		get phase() {
			return phase;
		},
		get viewerRole() {
			return viewerRole;
		},
		get map() {
			return map;
		},
		get currentRound() {
			return currentRound;
		},
		get maxRounds() {
			return maxRounds;
		},
		get matchSeed() {
			return matchSeed;
		},
		get units() {
			return units;
		},
		get towerA() {
			return towerA;
		},
		get towerB() {
			return towerB;
		},
		get visibleTiles() {
			return visibleTiles;
		},
		get animationQueue() {
			return animationQueue;
		},
		get isAnimating() {
			return isAnimating;
		},
		get eventLog() {
			return eventLog;
		},
		get turnOrder() {
			return turnOrder;
		},
		get activeUnitId() {
			return activeUnitId;
		},
		get winner() {
			return winner;
		},
		get winCondition() {
			return winCondition;
		},
		get efficiencyA() {
			return efficiencyA;
		},
		get efficiencyB() {
			return efficiencyB;
		},
		get revealedPrompts() {
			return revealedPrompts;
		},
		get moneymatchResult() {
			return moneymatchResult;
		},
		get fogEnabled() {
			return fogEnabled;
		},
		get aliveUnitsA() {
			return aliveUnitsA;
		},
		get aliveUnitsB() {
			return aliveUnitsB;
		},
		get isMatchOver() {
			return isMatchOver;
		},
		get lastSequenceId() {
			return lastSequenceId;
		},
		get playbackSpeed() {
			return playbackSpeed;
		},
		get unitTurnData() {
			return unitTurnData;
		},
		get selectedUnitId() {
			return selectedUnitId;
		},
		processEvent,
		selectUnit,
		skipToCurrentState,
		setPlaybackSpeed,
		processNextAnimation,
		popNextAnimation,
		completeCurrentAnimation,
		reset
	};
}

export type MatchState = ReturnType<typeof createMatchState>;
