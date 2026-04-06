import type { TutorialStep } from './types.js';

/**
 * feedToEvent is a 0-based index into the recorded events array.
 * -1 means "don't feed any events yet".
 * The controller feeds all events from cursor up to feedToEvent (inclusive).
 *
 * Key event indices (from recorded tutorialEvents.json):
 *   0: matchInit
 *   1: roundStart round=1
 *   3: turnResolve b_scout_4 reveal
 *   8: turnResolve a_scout_4 reveal
 *  21: turnResolve b_warrior_0 defend
 *  33: turnResolve a_warrior_0 defend
 *  44: roundEnd round=1
 *  88: roundEnd round=2
 * 132: roundEnd round=3
 * 145: turnResolve b_lancer_1 pierce
 * 150: turnResolve a_lancer_1 pierce
 * 163: turnResolve a_archer_2 rain
 * 172: turnResolve a_monk_3 heal
 * 180: roundEnd round=4
 * 189: unitDeath b_lancer_1
 * 225: roundEnd round=5
 * 271: roundEnd round=6
 * 400: roundEnd round=10
 * 401: matchEnd
 * 402: promptReveal
 */
export const TUTORIAL_STEPS: TutorialStep[] = [
	// ── Welcome ──
	{
		id: 'welcome-1',
		phase: 'Welcome',
		title: 'Welcome to Airena!',
		body: 'Airena is an AI vs AI tactical combat game. Two teams of 5 units battle on a tile-based map, each controlled by an LLM you configure with custom prompts.',
		highlight: 'none',
		tooltipPosition: 'center',
		feedToEvent: -1
	},
	{
		id: 'welcome-2',
		phase: 'Welcome',
		title: 'How It Works',
		body: 'Each match runs for up to 10 rounds. Units take turns moving, attacking, and using abilities. The goal: destroy the enemy tower or deal the most damage by timeout. Let\'s see it in action!',
		highlight: 'none',
		tooltipPosition: 'center',
		feedToEvent: -1
	},

	// ── Lobby Setup ──
	{
		id: 'lobby-overview',
		phase: 'Lobby Setup',
		title: 'The Lobby',
		body: 'Before a match starts, you configure your squad in the lobby. This is where you set your API key, pick an LLM model, customize unit prompts, and save loadouts. Let\'s walk through it.',
		highlight: 'none',
		tooltipPosition: 'center',
		feedToEvent: -1,
		view: 'lobby'
	},
	{
		id: 'lobby-api-key',
		phase: 'Lobby Setup',
		title: 'API Key',
		body: 'You need an OpenRouter API key to play. Go to openrouter.ai, sign up, and create a key. Paste it here — it\'s stored securely and never shared with opponents.',
		highlight: 'lobby-api-key',
		tooltipPosition: 'right',
		feedToEvent: -1,
		view: 'lobby'
	},
	{
		id: 'lobby-model',
		phase: 'Lobby Setup',
		title: 'Choosing a Model',
		body: 'Pick which LLM controls ALL your units. DeepSeek is cheap and fast, Claude and GPT-4o are smarter but cost more. You can also paste any OpenRouter model ID for full flexibility.',
		highlight: 'lobby-model',
		tooltipPosition: 'right',
		feedToEvent: -1,
		view: 'lobby'
	},
	{
		id: 'lobby-squad',
		phase: 'Lobby Setup',
		title: 'Your Squad',
		body: '5 unit slots — each has a class, name, and stats. Click a unit row to expand its config. You can change classes but the default lineup (warrior, lancer, archer, monk, scout) covers all roles.',
		highlight: 'lobby-squad',
		tooltipPosition: 'right',
		feedToEvent: -1,
		view: 'lobby'
	},
	{
		id: 'lobby-prompt',
		phase: 'Lobby Setup',
		title: 'Writing Prompts',
		body: 'This is the most important part — your custom prompt tells the LLM how to play each unit. Each class has a default prompt, but tweaking them is how you gain an edge. Be specific about priorities and tactics!',
		highlight: 'lobby-prompt',
		tooltipPosition: 'top',
		feedToEvent: -1,
		view: 'lobby'
	},
	{
		id: 'lobby-tokens',
		phase: 'Lobby Setup',
		title: 'Token Limits',
		body: 'Max tokens controls how much the LLM can "think" per turn. More tokens = smarter moves but costs more. The 512-2048 range covers most strategies. Start at 1024 and adjust from there.',
		highlight: 'lobby-tokens',
		tooltipPosition: 'top',
		feedToEvent: -1,
		view: 'lobby'
	},
	{
		id: 'lobby-loadouts',
		phase: 'Lobby Setup',
		title: 'Loadouts',
		body: 'Save and load squad presets so you don\'t have to reconfigure every match. Your last config auto-saves as "Last Used" so you can jump right in. Use named presets to experiment with different strategies.',
		highlight: 'lobby-loadouts',
		tooltipPosition: 'bottom',
		feedToEvent: -1,
		view: 'lobby'
	},

	// ── UI Orientation ──
	{
		id: 'ui-board',
		phase: 'UI Orientation',
		title: 'The Battlefield',
		body: 'This is the game board — a 32x32 tile map with terrain features like trees, rocks, and elevation. Units from both teams are placed near their towers. You can drag to pan and scroll to zoom.',
		highlight: 'game-board',
		tooltipPosition: 'center',
		feedToEvent: 0 // matchInit
	},
	{
		id: 'ui-towers',
		phase: 'UI Orientation',
		title: 'Tower HP & Round Counter',
		body: 'The top bar shows each tower\'s HP (blue for Team A, red for Team B) and the current round. Destroy the enemy tower to win, or have more tower HP when time runs out.',
		highlight: 'tower-bars',
		tooltipPosition: 'bottom',
		feedToEvent: 0
	},
	{
		id: 'ui-team-a',
		phase: 'UI Orientation',
		title: 'Team A Roster',
		body: 'The left sidebar shows Team A\'s units with their HP bars. Click any unit to inspect its stats, abilities, and last action. Dead units are grayed out.',
		highlight: 'team-a',
		tooltipPosition: 'right',
		feedToEvent: 0
	},
	{
		id: 'ui-team-b',
		phase: 'UI Orientation',
		title: 'Team B Roster',
		body: 'The right sidebar mirrors Team B\'s roster. In a real match, you\'d see your opponent\'s units here — keeping track of which are alive helps you strategize.',
		highlight: 'team-b',
		tooltipPosition: 'left',
		feedToEvent: 0
	},

	// ── Unit Classes ──
	{
		id: 'class-warrior',
		phase: 'Unit Classes',
		title: 'Warrior',
		body: '80 HP, 20 damage, range 1. The frontline tank. Ability: DEFEND — redirects attacks from a nearby ally to the warrior. Great for protecting fragile units.',
		highlight: 'inspection',
		tooltipPosition: 'bottom',
		feedToEvent: 0,
		autoSelectUnit: 'a_warrior_0'
	},
	{
		id: 'class-lancer',
		phase: 'Unit Classes',
		title: 'Lancer',
		body: '50 HP, 25 damage, range 1, fast. A mobile striker. Ability: PIERCE — charges in a direction dealing 30 damage to the first enemy hit. High risk, high reward.',
		highlight: 'inspection',
		tooltipPosition: 'bottom',
		feedToEvent: 0,
		autoSelectUnit: 'a_lancer_1'
	},
	{
		id: 'class-archer',
		phase: 'Unit Classes',
		title: 'Archer',
		body: '35 HP, 15 damage, range 4. Deals damage from afar. Ability: RAIN — area-of-effect attack that hits all units within 2 tiles of the target. Watch for friendly fire!',
		highlight: 'inspection',
		tooltipPosition: 'bottom',
		feedToEvent: 0,
		autoSelectUnit: 'a_archer_2'
	},
	{
		id: 'class-monk',
		phase: 'Unit Classes',
		title: 'Monk',
		body: '40 HP, 8 damage, range 1. The team\'s healer. Ability: HEAL — restores 25 HP to a nearby ally. Low damage but essential for keeping your fighters alive.',
		highlight: 'inspection',
		tooltipPosition: 'bottom',
		feedToEvent: 0,
		autoSelectUnit: 'a_monk_3'
	},
	{
		id: 'class-scout',
		phase: 'Unit Classes',
		title: 'Scout',
		body: '30 HP, 10 damage, range 1, fastest unit (speed 7). Ability: REVEAL — exposes all enemy positions. Fragile but invaluable for intel when fog-of-war is active.',
		highlight: 'inspection',
		tooltipPosition: 'bottom',
		feedToEvent: 0,
		autoSelectUnit: 'a_scout_4'
	},

	// ── Actions in Play ──
	{
		id: 'action-reveal',
		phase: 'Actions in Play',
		title: 'Scouts Reveal!',
		body: 'Watch the event log — both scouts use REVEAL on their first turn, exposing enemy positions. Abilities have cooldowns, so timing matters.',
		highlight: 'event-log',
		tooltipPosition: 'top',
		feedToEvent: 10 // Through both scout reveals
	},
	{
		id: 'action-round1',
		phase: 'Actions in Play',
		title: 'Round 1 Complete',
		body: 'Warriors defend allies, units move into position. Each unit acts once per round in speed order. Faster units (scouts, lancers) move first — positioning is everything.',
		highlight: 'event-log',
		tooltipPosition: 'top',
		feedToEvent: 44 // roundEnd round=1
	},
	{
		id: 'action-positioning',
		phase: 'Actions in Play',
		title: 'Closing the Gap',
		body: 'Rounds 2-3: units advance toward each other. Notice how some actions fail — warriors can\'t DEFEND allies out of range. The LLM must learn the rules through its prompt.',
		highlight: 'game-board',
		tooltipPosition: 'center',
		feedToEvent: 132 // roundEnd round=3
	},
	{
		id: 'action-abilities',
		phase: 'Actions in Play',
		title: 'Abilities Unleashed',
		body: 'Round 4 brings the action: lancers PIERCE through enemies, the archer uses RAIN for area damage, and the monk heals a wounded ally. Cooldowns reset and abilities become available again.',
		highlight: 'event-log',
		tooltipPosition: 'top',
		feedToEvent: 180 // roundEnd round=4
	},

	// ── Terrain & Strategy ──
	{
		id: 'terrain-overview',
		phase: 'Terrain & Strategy',
		title: 'Terrain Matters',
		body: 'Trees, rocks, and bushes block movement. Elevated tiles provide a damage reduction bonus. Dropping off elevation costs 5 HP. Smart positioning around terrain is key to victory.',
		highlight: 'game-board',
		tooltipPosition: 'center',
		feedToEvent: 180
	},
	{
		id: 'terrain-combat',
		phase: 'Terrain & Strategy',
		title: 'First Blood',
		body: 'Round 5: the first units fall! Combat intensifies as teams engage. Notice how deaths remove units from the roster — losing key units like your healer can swing the match.',
		highlight: 'event-log',
		tooltipPosition: 'top',
		feedToEvent: 225 // roundEnd round=5 (includes first death)
	},

	// ── LLM Integration ──
	{
		id: 'llm-control',
		phase: 'LLM Integration',
		title: 'LLM-Controlled Units',
		body: 'Each unit is controlled by an AI model you choose (GPT-4o, Claude, Gemini, etc.). Every turn, the LLM receives the game state and your custom prompt, then decides what to do.',
		highlight: 'none',
		tooltipPosition: 'center',
		feedToEvent: 225
	},
	{
		id: 'llm-prompts',
		phase: 'LLM Integration',
		title: 'Prompt Engineering',
		body: 'Your custom prompt is the secret weapon. Tell your warrior to "always protect the archer" or your scout to "retreat when below 50% HP". Better prompts = smarter units = more wins!',
		highlight: 'none',
		tooltipPosition: 'center',
		feedToEvent: 225
	},

	// ── Wrap-up ──
	{
		id: 'complete',
		phase: 'Wrap-up',
		title: 'Tutorial Complete!',
		body: 'You now know the basics of Airena. Sign up to build your squad, write custom prompts, and battle other players. May the best prompts win!',
		highlight: 'none',
		tooltipPosition: 'center',
		feedToEvent: 402 // All events including matchEnd + promptReveal
	}
];
