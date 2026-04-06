export type HighlightRegion =
	| 'tower-bars'
	| 'team-a'
	| 'team-b'
	| 'inspection'
	| 'event-log'
	| 'game-board'
	| 'lobby-api-key'
	| 'lobby-model'
	| 'lobby-squad'
	| 'lobby-prompt'
	| 'lobby-tokens'
	| 'lobby-loadouts'
	| 'none';

export type TooltipPosition = 'top' | 'bottom' | 'left' | 'right' | 'center';

export type TutorialView = 'lobby' | 'match';

export type TutorialPhase =
	| 'Welcome'
	| 'Lobby Setup'
	| 'UI Orientation'
	| 'Unit Classes'
	| 'Actions in Play'
	| 'Terrain & Strategy'
	| 'LLM Integration'
	| 'Wrap-up';

export type TutorialStep = {
	readonly id: string;
	readonly phase: TutorialPhase;
	readonly title: string;
	readonly body: string;
	readonly highlight: HighlightRegion;
	readonly tooltipPosition: TooltipPosition;
	readonly feedToEvent: number;
	readonly autoSelectUnit?: string;
	readonly view?: TutorialView;
};
