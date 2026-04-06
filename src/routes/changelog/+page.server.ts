import { generateMap } from '$lib/server/engine/mapGenerator.js';
import type { PageServerLoad } from './$types.js';

export const load: PageServerLoad = async () => {
	const seed = 42;
	return { map: generateMap(seed), seed };
};
