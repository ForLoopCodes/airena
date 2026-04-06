import type { LoadedAtlas } from './types';
import { getAtlasConfig } from './atlas';

export type ProgressCallback = (loaded: number, total: number) => void;

export function loadImage(url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => {
			resolve(img);
		};
		img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
		img.src = url;
	});
}

export async function preloadImageUrls(
	urls: string[],
	onProgress?: ProgressCallback
): Promise<HTMLImageElement[]> {
	const total = urls.length;
	let loaded = 0;
	onProgress?.(0, total);

	return Promise.all(
		urls.map(async (url) => {
			const image = await loadImage(url);
			loaded += 1;
			onProgress?.(loaded, total);
			return image;
		})
	);
}

export function clearImageCache(): void {
	return;
}
