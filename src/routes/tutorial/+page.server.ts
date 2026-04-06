import { generateMap } from '$lib/server/engine/mapGenerator.js';
import { TEST_SEED } from '$lib/server/engine/testScenario.js';

export function load() {
	return {
		map: generateMap(TEST_SEED),
		seed: TEST_SEED
	};
}
