export type Screen = 'menu' | 'lobby' | 'playing' | 'results';

export type PlayerSlot = 'A' | 'B';

export function createAppState() {
	let screen = $state<Screen>('menu');
	let matchId = $state<string | null>(null);
	let playerSlot = $state<PlayerSlot | null>(null);
	let playerId = $state<string | null>(null);

	function goToLobby(id: string, slot: PlayerSlot, pid: string) {
		matchId = id;
		playerSlot = slot;
		playerId = pid;
		screen = 'lobby';
	}

	function goToPlaying() {
		screen = 'playing';
	}

	function goToResults() {
		screen = 'results';
	}

	function goToSpectating(id: string, pid: string) {
		matchId = id;
		playerId = pid;
		playerSlot = null;
		screen = 'playing';
	}

	function goToMenu() {
		screen = 'menu';
		matchId = null;
		playerSlot = null;
		playerId = null;
	}

	return {
		get screen() {
			return screen;
		},
		get matchId() {
			return matchId;
		},
		get playerSlot() {
			return playerSlot;
		},
		get playerId() {
			return playerId;
		},
		goToLobby,
		goToPlaying,
		goToSpectating,
		goToResults,
		goToMenu
	};
}

export type AppState = ReturnType<typeof createAppState>;
