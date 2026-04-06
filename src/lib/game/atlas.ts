import type { AtlasConfig, AtlasRegion, UniformGridConfig, SpriteStripConfig } from './types';

const registry = new Map<string, AtlasConfig>();

export function registerAtlas(name: string, config: AtlasConfig): void {
	registry.set(name, config);
}

export function getAtlasConfig(name: string): AtlasConfig | undefined {
	return registry.get(name);
}

export function getRegisteredAtlasNames(): string[] {
	return [...registry.keys()];
}

function resolveUniformGrid(
	config: UniformGridConfig,
	regionName: string
): AtlasRegion | undefined {
	const pos = config.names[regionName];
	if (!pos) return undefined;
	const [col, row] = pos;
	return {
		name: regionName,
		x: col * config.tileWidth,
		y: row * config.tileHeight,
		width: config.tileWidth,
		height: config.tileHeight
	};
}

function resolveSpriteStrip(
	config: SpriteStripConfig,
	regionName: string
): AtlasRegion | undefined {
	let frameIndex: number | undefined;

	if (config.names) {
		frameIndex = config.names[regionName];
	}

	if (frameIndex === undefined) {
		const parsed = parseInt(regionName, 10);
		if (!Number.isNaN(parsed) && parsed >= 0 && parsed < config.frameCount) {
			frameIndex = parsed;
		}
	}

	if (frameIndex === undefined) return undefined;

	return {
		name: regionName,
		x: frameIndex * config.frameWidth,
		y: 0,
		width: config.frameWidth,
		height: config.frameHeight
	};
}

export function resolveRegion(
	tileId: string
): { atlasName: string; config: AtlasConfig; region: AtlasRegion } | undefined {
	const separatorIndex = tileId.indexOf(':');
	if (separatorIndex === -1) return undefined;

	const atlasName = tileId.slice(0, separatorIndex);
	const regionName = tileId.slice(separatorIndex + 1);

	const config = registry.get(atlasName);
	if (!config) return undefined;

	let region: AtlasRegion | undefined;

	switch (config.kind) {
		case 'uniform-grid':
			region = resolveUniformGrid(config, regionName);
			break;
		case 'sprite-strip':
			region = resolveSpriteStrip(config, regionName);
			break;
	}

	if (!region) return undefined;

	return { atlasName, config, region };
}
