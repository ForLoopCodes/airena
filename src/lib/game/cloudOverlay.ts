import { loadImage } from './imageLoader';
import cloud1Url from '$lib/assets/Clouds/Clouds_01.png';
import cloud2Url from '$lib/assets/Clouds/Clouds_02.png';
import cloud3Url from '$lib/assets/Clouds/Clouds_03.png';
import cloud4Url from '$lib/assets/Clouds/Clouds_04.png';
import cloud5Url from '$lib/assets/Clouds/Clouds_05.png';
import cloud6Url from '$lib/assets/Clouds/Clouds_06.png';
import cloud7Url from '$lib/assets/Clouds/Clouds_07.png';
import cloud8Url from '$lib/assets/Clouds/Clouds_08.png';

export type CloudInstance = {
	x: number;
	y: number;
	speed: number;
	imageIndex: number;
};

const cloudUrls = [
	cloud1Url,
	cloud2Url,
	cloud3Url,
	cloud4Url,
	cloud5Url,
	cloud6Url,
	cloud7Url,
	cloud8Url
];

const CLOUD_OPACITY = 0.3;
const CLOUD_COUNT = 12;
const MIN_SPEED = 10;
const MAX_SPEED = 25;
const CLOUD_DISPLAY_WIDTH = 1152;
const CLOUD_DISPLAY_HEIGHT = 512;

export async function loadCloudImages(): Promise<HTMLImageElement[]> {
	return Promise.all(cloudUrls.map((url) => loadImage(url)));
}

/**
 * Finds the Y row with the fewest clouds to keep distribution even.
 * Divides the map height into rows and picks the least-populated one,
 * then randomizes within that row.
 */
function pickDistributedY(clouds: CloudInstance[], mapHeight: number): number {
	const rowCount = Math.max(1, Math.floor(mapHeight / CLOUD_DISPLAY_HEIGHT));
	const rowHeight = mapHeight / rowCount;

	// Count clouds per row
	const counts = new Array<number>(rowCount).fill(0);
	for (const cloud of clouds) {
		const row = Math.min(rowCount - 1, Math.floor(cloud.y / rowHeight));
		counts[row]++;
	}

	// Find the row(s) with the fewest clouds
	let minCount = Infinity;
	for (const c of counts) {
		if (c < minCount) minCount = c;
	}
	const candidates: number[] = [];
	for (let i = 0; i < rowCount; i++) {
		if (counts[i] === minCount) candidates.push(i);
	}

	// Pick a random least-populated row and randomize Y within it
	const row = candidates[Math.floor(Math.random() * candidates.length)];
	return row * rowHeight + Math.random() * rowHeight;
}

/** Spawns clouds evenly distributed across the full map in world-space coordinates. */
export function createCloudField(mapWidth: number, mapHeight: number): CloudInstance[] {
	const clouds: CloudInstance[] = [];
	// Distribute X evenly across the map width, with jitter
	const xSlotWidth = (mapWidth + CLOUD_DISPLAY_WIDTH) / CLOUD_COUNT;

	for (let i = 0; i < CLOUD_COUNT; i++) {
		const baseX = i * xSlotWidth - CLOUD_DISPLAY_WIDTH;
		clouds.push({
			x: baseX + Math.random() * xSlotWidth,
			y: pickDistributedY(clouds, mapHeight),
			speed: MIN_SPEED + Math.random() * (MAX_SPEED - MIN_SPEED),
			imageIndex: Math.floor(Math.random() * cloudUrls.length)
		});
	}
	return clouds;
}

/** Drifts clouds in world-space; respawns from the left in the least-populated Y row. */
export function updateClouds(
	clouds: CloudInstance[],
	deltaMs: number,
	mapWidth: number,
	mapHeight: number
): void {
	const deltaSec = deltaMs / 1000;
	for (const cloud of clouds) {
		cloud.x += cloud.speed * deltaSec;
		if (cloud.x > mapWidth) {
			cloud.x = -CLOUD_DISPLAY_WIDTH;
			cloud.y = pickDistributedY(clouds, mapHeight);
			cloud.speed = MIN_SPEED + Math.random() * (MAX_SPEED - MIN_SPEED);
			cloud.imageIndex = Math.floor(Math.random() * cloudUrls.length);
		}
	}
}

/** Draws clouds offset by camera so they move with the battlefield when panning. */
export function drawClouds(
	ctx: CanvasRenderingContext2D,
	clouds: CloudInstance[],
	images: HTMLImageElement[],
	cameraX: number,
	cameraY: number
): void {
	const prevAlpha = ctx.globalAlpha;
	ctx.globalAlpha = CLOUD_OPACITY;

	for (const cloud of clouds) {
		const img = images[cloud.imageIndex];
		if (!img) continue;

		const screenX = cloud.x - cameraX;
		const screenY = cloud.y - cameraY;

		// Skip if off-screen
		if (screenX + CLOUD_DISPLAY_WIDTH < 0 || screenX > ctx.canvas.width) continue;
		if (screenY + CLOUD_DISPLAY_HEIGHT < 0 || screenY > ctx.canvas.height) continue;

		ctx.drawImage(img, screenX, screenY, CLOUD_DISPLAY_WIDTH, CLOUD_DISPLAY_HEIGHT);
	}

	ctx.globalAlpha = prevAlpha;
}
