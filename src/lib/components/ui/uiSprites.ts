import type {
	NineSliceDef,
	ThreeSliceHDef,
	SpriteRect,
	Insets,
	ButtonColor,
	ButtonShape,
	RibbonColor,
	BarSize
} from './uiTypes';

// --- Vite static image imports ---

// Big buttons
import bigBlueRegularUrl from '$lib/assets/UI Elements/Buttons/BigBlueButton_Regular.png';
import bigBluePressedUrl from '$lib/assets/UI Elements/Buttons/BigBlueButton_Pressed.png';
import bigRedRegularUrl from '$lib/assets/UI Elements/Buttons/BigRedButton_Regular.png';
import bigRedPressedUrl from '$lib/assets/UI Elements/Buttons/BigRedButton_Pressed.png';

// Small buttons
import smallBlueRoundRegularUrl from '$lib/assets/UI Elements/Buttons/SmallBlueRoundButton_Regular.png';
import smallBlueRoundPressedUrl from '$lib/assets/UI Elements/Buttons/SmallBlueRoundButton_Pressed.png';
import smallRedRoundRegularUrl from '$lib/assets/UI Elements/Buttons/SmallRedRoundButton_Regular.png';
import smallRedRoundPressedUrl from '$lib/assets/UI Elements/Buttons/SmallRedRoundButton_Pressed.png';
import smallBlueSquareRegularUrl from '$lib/assets/UI Elements/Buttons/SmallBlueSquareButton_Regular.png';
import smallBlueSquarePressedUrl from '$lib/assets/UI Elements/Buttons/SmallBlueSquareButton_Pressed.png';
import smallRedSquareRegularUrl from '$lib/assets/UI Elements/Buttons/SmallRedSquareButton_Regular.png';
import smallRedSquarePressedUrl from '$lib/assets/UI Elements/Buttons/SmallRedSquareButton_Pressed.png';

// Tiny buttons
import tinyRoundBlueUrl from '$lib/assets/UI Elements/Buttons/TinyRoundBlueButton.png';
import tinyRoundRedUrl from '$lib/assets/UI Elements/Buttons/TinyRoundRedButton.png';
import tinySquareBlueUrl from '$lib/assets/UI Elements/Buttons/TinySquareBlueButton.png';
import tinySquareRedUrl from '$lib/assets/UI Elements/Buttons/TinySquareRedButton.png';

// Banner
import bannerUrl from '$lib/assets/UI Elements/Banners/Banner.png';

// Ribbons
import bigRibbonsUrl from '$lib/assets/UI Elements/Ribbons/BigRibbons.png';
import smallRibbonsUrl from '$lib/assets/UI Elements/Ribbons/SmallRibbons.png';

// Bars
import bigBarBaseUrl from '$lib/assets/UI Elements/Bars/BigBar_Base.png';
import bigBarFillUrl from '$lib/assets/UI Elements/Bars/BigBar_Fill.png';
import smallBarBaseUrl from '$lib/assets/UI Elements/Bars/SmallBar_Base.png';

// --- Nine-slice definitions ---

// BigButton Regular (320x320)
// Cols: x=19 w=45, x=128 w=64, x=256 w=45
// Rows: y=17 h=47, y=128 h=64, y=256 h=47
function makeNineSlice(
	cols: [number, number, number, number, number, number],
	rows: [number, number, number, number, number, number]
): NineSliceDef {
	const [cx0, cw0, cx1, cw1, cx2, cw2] = cols;
	const [ry0, rh0, ry1, rh1, ry2, rh2] = rows;
	return {
		tl: { x: cx0, y: ry0, w: cw0, h: rh0 },
		top: { x: cx1, y: ry0, w: cw1, h: rh0 },
		tr: { x: cx2, y: ry0, w: cw2, h: rh0 },
		left: { x: cx0, y: ry1, w: cw0, h: rh1 },
		center: { x: cx1, y: ry1, w: cw1, h: rh1 },
		right: { x: cx2, y: ry1, w: cw2, h: rh1 },
		bl: { x: cx0, y: ry2, w: cw0, h: rh2 },
		bottom: { x: cx1, y: ry2, w: cw1, h: rh2 },
		br: { x: cx2, y: ry2, w: cw2, h: rh2 }
	};
}

export const bigButtonRegularDef: NineSliceDef = makeNineSlice(
	[19, 45, 128, 64, 256, 45],
	[17, 47, 128, 64, 256, 47]
);

export const bigButtonPressedDef: NineSliceDef = makeNineSlice(
	[14, 50, 128, 64, 256, 50],
	[28, 36, 128, 64, 256, 49]
);

// Banner (448x448) — asymmetric
// Cols: x=28 w=100, x=192 w=64, x=320 w=84
// Rows: y=60 h=68, y=192 h=64, y=320 h=111
export const bannerDef: NineSliceDef = makeNineSlice(
	[28, 100, 192, 64, 320, 84],
	[60, 68, 192, 64, 320, 111]
);

// --- Three-slice definitions ---

// BigRibbons (448x640): 5 color rows
// Cols: x=30 w=98, x=192 w=64, x=320 w=97
// Rows: y=20,148,276,404,532 each h=103
const bigRibbonColors: RibbonColor[] = ['teal', 'red', 'yellow', 'purple', 'gray'];
const bigRibbonYs = [20, 148, 276, 404, 532];
const bigRibbonH = 103;

function makeBigRibbonDef(rowY: number): ThreeSliceHDef {
	return {
		left: { x: 30, y: rowY, w: 98, h: bigRibbonH },
		center: { x: 192, y: rowY, w: 64, h: bigRibbonH },
		right: { x: 320, y: rowY, w: 97, h: bigRibbonH }
	};
}

export const bigRibbonDefs: Record<RibbonColor, ThreeSliceHDef> = Object.fromEntries(
	bigRibbonColors.map((color, i) => [color, makeBigRibbonDef(bigRibbonYs[i])])
) as Record<RibbonColor, ThreeSliceHDef>;

// SmallRibbons (320x640): 10 variants (5 colors x 2 sizes alternating)
// Cols: x=2 w=62, x=128 w=64, x=256 w=62
// Rows alternate 60h then 54h, starting at various Y positions
// Row layout (measured): y=6 h=60, y=70 h=54, y=134 h=60, y=198 h=54, ...
const smallRibbonRowsY = [6, 70, 134, 198, 262, 326, 390, 454, 518, 582];
const smallRibbonRowsH = [60, 54, 60, 54, 60, 54, 60, 54, 60, 54];

function makeSmallRibbonDef(rowY: number, rowH: number): ThreeSliceHDef {
	return {
		left: { x: 2, y: rowY, w: 62, h: rowH },
		center: { x: 128, y: rowY, w: 64, h: rowH },
		right: { x: 256, y: rowY, w: 62, h: rowH }
	};
}

// Index: 0=teal regular, 1=teal small, 2=red regular, 3=red small, etc.
const smallRibbonColors: RibbonColor[] = ['teal', 'red', 'yellow', 'purple', 'gray'];

export const smallRibbonDefs: Record<
	RibbonColor,
	{ regular: ThreeSliceHDef; small: ThreeSliceHDef }
> = Object.fromEntries(
	smallRibbonColors.map((color, i) => [
		color,
		{
			regular: makeSmallRibbonDef(smallRibbonRowsY[i * 2], smallRibbonRowsH[i * 2]),
			small: makeSmallRibbonDef(smallRibbonRowsY[i * 2 + 1], smallRibbonRowsH[i * 2 + 1])
		}
	])
) as Record<RibbonColor, { regular: ThreeSliceHDef; small: ThreeSliceHDef }>;

// --- Bar definitions ---

// BigBar Base (320x64): 3-slice
// Cols: x=40 w=24, x=128 w=64, x=256 w=24 / Row: y=9 h=51
export const bigBarBaseDef: ThreeSliceHDef = {
	left: { x: 40, y: 9, w: 24, h: 51 },
	center: { x: 128, y: 9, w: 64, h: 51 },
	right: { x: 256, y: 9, w: 24, h: 51 }
};

// BigBar Fill (64x64): single tile at (0,20,64,24)
export const bigBarFillRect: SpriteRect = { x: 0, y: 20, w: 64, h: 24 };

// SmallBar Base (320x64): 3-slice
// Cols: x=49 w=15, x=128 w=64, x=256 w=15 / Row: y=22 h=19
export const smallBarBaseDef: ThreeSliceHDef = {
	left: { x: 49, y: 22, w: 15, h: 19 },
	center: { x: 128, y: 22, w: 64, h: 19 },
	right: { x: 256, y: 22, w: 15, h: 19 }
};

// --- Small button sprite rects ---
// Small buttons are 128x128 single sprites (no slicing needed)
export const smallButtonRect: SpriteRect = { x: 0, y: 0, w: 128, h: 128 };

// Tiny buttons are 64x64 single sprites
export const tinyButtonRect: SpriteRect = { x: 0, y: 0, w: 64, h: 64 };

// --- Image URL lookups ---

export const bigButtonImages: Record<ButtonColor, { regular: string; pressed: string }> = {
	blue: { regular: bigBlueRegularUrl, pressed: bigBluePressedUrl },
	red: { regular: bigRedRegularUrl, pressed: bigRedPressedUrl }
};

type SmallButtonKey = `${ButtonColor}_${ButtonShape}`;

export const smallButtonImages: Record<SmallButtonKey, { regular: string; pressed: string }> = {
	blue_round: {
		regular: smallBlueRoundRegularUrl,
		pressed: smallBlueRoundPressedUrl
	},
	blue_square: {
		regular: smallBlueSquareRegularUrl,
		pressed: smallBlueSquarePressedUrl
	},
	red_round: { regular: smallRedRoundRegularUrl, pressed: smallRedRoundPressedUrl },
	red_square: {
		regular: smallRedSquareRegularUrl,
		pressed: smallRedSquarePressedUrl
	}
};

export const tinyButtonImages: Record<`${ButtonColor}_${ButtonShape}`, string> = {
	blue_round: tinyRoundBlueUrl,
	blue_square: tinySquareBlueUrl,
	red_round: tinyRoundRedUrl,
	red_square: tinySquareRedUrl
};

export const bannerImage: string = bannerUrl;
export const bigRibbonsImage: string = bigRibbonsUrl;
export const smallRibbonsImage: string = smallRibbonsUrl;

export const barImages: Record<BarSize, { base: string; fill: string }> = {
	big: { base: bigBarBaseUrl, fill: bigBarFillUrl },
	small: { base: smallBarBaseUrl, fill: bigBarFillUrl }
};

export const bigButtonInsets: Insets = { top: 17, right: 19, bottom: 17, left: 19 };
export const bigButtonContentInsets: Insets = { top: 16, right: 20, bottom: 16, left: 20 };
export const smallButtonInsets: Insets = { top: 8, right: 8, bottom: 8, left: 8 };
export const smallButtonContentInsets: Insets = { top: 10, right: 16, bottom: 10, left: 16 };
export const tinyButtonInsets: Insets = { top: 4, right: 4, bottom: 4, left: 4 };
export const tinyButtonContentInsets: Insets = { top: 6, right: 10, bottom: 8, left: 10 };
export const bannerInsets: Insets = { top: 0, right: 27, bottom: 77, left: 45 };
export const bigRibbonInsets: Insets = { top: 20, right: 31, bottom: 10, left: 30 };
export const bigRibbonContentInsets: Insets = { top: -10, right: 0, bottom: 2, left: 0 };
export const smallRibbonRegularInsets: Insets = { top: -10, right: 2, bottom: 2, left: 2 };
export const smallRibbonSmallInsets: Insets = { top: -10, right: 2, bottom: 2, left: 2 };
export const smallRibbonContentInsets: Insets = { top: -7, right: 0, bottom: 0, left: 0 };
