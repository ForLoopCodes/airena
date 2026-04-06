import type { SpriteRect, NineSliceDef, ThreeSliceHDef } from './uiTypes';

export function preparePixelCanvas(
	canvas: HTMLCanvasElement,
	w: number,
	h: number
): CanvasRenderingContext2D | null {
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	ctx.imageSmoothingEnabled = false;
	ctx.clearRect(0, 0, w, h);
	return ctx;
}

function drawSlice(
	ctx: CanvasRenderingContext2D,
	img: HTMLImageElement,
	src: SpriteRect,
	dx: number,
	dy: number,
	dw: number,
	dh: number
): void {
	if (dw <= 0 || dh <= 0 || src.w <= 0 || src.h <= 0) return;
	ctx.drawImage(img, src.x, src.y, src.w, src.h, dx, dy, dw, dh);
}

export function drawNineSlice(
	ctx: CanvasRenderingContext2D,
	img: HTMLImageElement,
	def: NineSliceDef,
	totalW: number,
	totalH: number,
	scale: number
): void {
	const lw = def.tl.w * scale;
	const rw = def.tr.w * scale;
	const th = def.tl.h * scale;
	const bh = def.bl.h * scale;
	const cw = totalW - lw - rw;
	const ch = totalH - th - bh;

	// Corners
	drawSlice(ctx, img, def.tl, 0, 0, lw, th);
	drawSlice(ctx, img, def.tr, totalW - rw, 0, rw, th);
	drawSlice(ctx, img, def.bl, 0, totalH - bh, lw, bh);
	drawSlice(ctx, img, def.br, totalW - rw, totalH - bh, rw, bh);

	// Edges
	drawSlice(ctx, img, def.top, lw, 0, cw, th);
	drawSlice(ctx, img, def.bottom, lw, totalH - bh, cw, bh);
	drawSlice(ctx, img, def.left, 0, th, lw, ch);
	drawSlice(ctx, img, def.right, totalW - rw, th, rw, ch);

	// Center
	drawSlice(ctx, img, def.center, lw, th, cw, ch);
}

export function drawThreeSliceH(
	ctx: CanvasRenderingContext2D,
	img: HTMLImageElement,
	def: ThreeSliceHDef,
	totalW: number,
	scale: number
): void {
	const lw = def.left.w * scale;
	const rw = def.right.w * scale;
	const h = def.left.h * scale;
	const cw = totalW - lw - rw;

	drawSlice(ctx, img, def.left, 0, 0, lw, h);
	drawSlice(ctx, img, def.center, lw, 0, cw, h);
	drawSlice(ctx, img, def.right, totalW - rw, 0, rw, h);
}

export function drawSingleSprite(
	ctx: CanvasRenderingContext2D,
	img: HTMLImageElement,
	src: SpriteRect,
	scale: number,
	offsetX = 0,
	offsetY = 0
): void {
	const dw = src.w * scale;
	const dh = src.h * scale;
	ctx.drawImage(img, src.x, src.y, src.w, src.h, offsetX, offsetY, dw, dh);
}
