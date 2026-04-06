import type { EventEnvelope } from '$lib/types/protocol.js';
import type { MatchState } from '$lib/game/matchState.svelte.js';
import type { TutorialStep } from './types.js';
import { TUTORIAL_STEPS } from './tutorialSteps.js';

export type TutorialState = 'idle' | 'running' | 'complete';

export function createTutorialController(
	matchState: MatchState,
	events: EventEnvelope[]
) {
	let currentStepIndex = $state(0);
	let eventCursor = $state(0);
	let tutorialState = $state<TutorialState>('idle');

	const currentStep = $derived<TutorialStep | null>(
		tutorialState === 'running' ? TUTORIAL_STEPS[currentStepIndex] ?? null : null
	);
	const totalSteps = TUTORIAL_STEPS.length;
	const stepNumber = $derived(currentStepIndex + 1);

	function feedEventsUpTo(targetIndex: number): void {
		if (targetIndex < 0) return;
		const end = Math.min(targetIndex, events.length - 1);
		while (eventCursor <= end) {
			matchState.processEvent(events[eventCursor]);
			eventCursor++;
		}
	}

	function applyStep(step: TutorialStep): void {
		feedEventsUpTo(step.feedToEvent);
		if (step.autoSelectUnit) {
			matchState.selectUnit(step.autoSelectUnit);
		}
	}

	function start(): void {
		matchState.reset();
		eventCursor = 0;
		currentStepIndex = 0;
		tutorialState = 'running';
		applyStep(TUTORIAL_STEPS[0]);
	}

	function next(): void {
		if (tutorialState !== 'running') return;
		if (currentStepIndex >= totalSteps - 1) {
			tutorialState = 'complete';
			return;
		}
		currentStepIndex++;
		applyStep(TUTORIAL_STEPS[currentStepIndex]);
	}

	function back(): void {
		if (tutorialState !== 'running') return;
		if (currentStepIndex <= 0) return;

		// Reset and replay events from scratch up to previous step
		matchState.reset();
		eventCursor = 0;
		currentStepIndex--;
		applyStep(TUTORIAL_STEPS[currentStepIndex]);
	}

	function skip(): void {
		if (tutorialState !== 'running') return;
		currentStepIndex = totalSteps - 1;
		applyStep(TUTORIAL_STEPS[currentStepIndex]);
		tutorialState = 'complete';
	}

	return {
		get currentStep() {
			return currentStep;
		},
		get currentStepIndex() {
			return currentStepIndex;
		},
		get stepNumber() {
			return stepNumber;
		},
		get totalSteps() {
			return totalSteps;
		},
		get tutorialState() {
			return tutorialState;
		},
		start,
		next,
		back,
		skip
	};
}

export type TutorialController = ReturnType<typeof createTutorialController>;
