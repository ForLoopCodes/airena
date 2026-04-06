export type SpriteRect = {
	readonly x: number;
	readonly y: number;
	readonly w: number;
	readonly h: number;
};

export type NineSliceDef = {
	readonly tl: SpriteRect;
	readonly top: SpriteRect;
	readonly tr: SpriteRect;
	readonly left: SpriteRect;
	readonly center: SpriteRect;
	readonly right: SpriteRect;
	readonly bl: SpriteRect;
	readonly bottom: SpriteRect;
	readonly br: SpriteRect;
};

export type ThreeSliceHDef = {
	readonly left: SpriteRect;
	readonly center: SpriteRect;
	readonly right: SpriteRect;
};

export type Insets = {
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
	readonly left: number;
};

export type ButtonColor = 'blue' | 'red';
export type ButtonShape = 'round' | 'square';
export type RibbonColor = 'teal' | 'red' | 'yellow' | 'purple' | 'gray';
export type BarSize = 'big' | 'small';
