/** A rectangular region within an image atlas */
export type AtlasRegion = {
	readonly name: string;
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
};

/** Configuration for a uniform grid atlas (e.g. grass tilemap: all tiles same size) */
export type UniformGridConfig = {
	readonly kind: 'uniform-grid';
	readonly imagePath: string;
	readonly tileWidth: number;
	readonly tileHeight: number;
	readonly columns: number;
	readonly rows: number;
	readonly names: Record<string, readonly [col: number, row: number]>;
};

/** Configuration for a horizontal sprite strip with uniform frame size */
export type SpriteStripConfig = {
	readonly kind: 'sprite-strip';
	readonly imagePath: string;
	readonly frameWidth: number;
	readonly frameHeight: number;
	readonly frameCount: number;
	readonly names?: Record<string, number>;
};

/** Union of all atlas configuration types */
export type AtlasConfig = UniformGridConfig | SpriteStripConfig;

/** A resolved atlas: config paired with its loaded image */
export type LoadedAtlas = {
	readonly config: AtlasConfig;
	readonly image: HTMLImageElement;
};

/** Tile identifier: "atlasName:regionName" */
export type TileId = string;

/** A 2D tile map: rows of tile identifiers */
export type TileMapData = {
	readonly width: number;
	readonly height: number;
	readonly tiles: readonly (readonly TileId[])[];
};

/** Camera position: pixel offset of the viewport's top-left corner into the map */
export type Camera = {
	x: number;
	y: number;
};

/** Canvas rendering configuration */
export type RenderConfig = {
	readonly tileDisplaySize: number;
	readonly canvasWidth: number;
	readonly canvasHeight: number;
};

/** Animation state for a sprite strip */
export type SpriteAnimation = {
	readonly atlasName: string;
	readonly frameCount: number;
	readonly frameDurationMs: number;
	readonly loop: boolean;
	currentFrame: number;
	elapsedMs: number;
	finished: boolean;
};

/** A sprite placed at a world position */
export type PlacedSprite = {
	animation: SpriteAnimation;
	x: number;
	y: number;
	width: number;
	height: number;
	sortY?: number;
	unitId?: string;
	opacity?: number;
};

/** A decoration overlay (cliff, rock, bush, tree, tower, stair) */
export type DecorationSprite = {
	readonly tileId?: TileId;
	readonly animation?: SpriteAnimation;
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
	readonly sortY: number;
	readonly occludesSprites?: boolean;
	readonly occlusionDepthTiles?: number;
};

/** Scene render data: ground tiles + sorted decoration overlays */
export type SceneRenderData = {
	readonly groundMap: TileMapData;
	readonly elevationOverlay: TileMapData;
	readonly decorations: DecorationSprite[];
};
