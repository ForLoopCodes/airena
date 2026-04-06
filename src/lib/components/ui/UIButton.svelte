<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ButtonColor, ButtonShape } from './uiTypes';
	import { loadImage } from '$lib/game/imageLoader';
	import { preparePixelCanvas, drawNineSlice, drawSingleSprite } from './sliceRenderer';
	import {
		bigButtonRegularDef,
		bigButtonPressedDef,
		bigButtonImages,
		bigButtonInsets,
		bigButtonContentInsets,
		smallButtonImages,
		smallButtonRect,
		smallButtonInsets,
		smallButtonContentInsets,
		tinyButtonImages,
		tinyButtonRect,
		tinyButtonInsets,
		tinyButtonContentInsets
	} from './uiSprites';

	let {
		variant = 'big',
		color = 'blue',
		shape = 'round',
		scale = 2,
		width,
		height,
		disabled = false,
		onclick,
		type = 'button',
		children
	}: {
		variant?: 'big' | 'small' | 'tiny';
		color?: ButtonColor;
		shape?: ButtonShape;
		scale?: number;
		width?: number;
		height?: number;
		disabled?: boolean;
		onclick?: (e: MouseEvent | KeyboardEvent) => void;
		type?: 'button' | 'submit' | 'reset';
		children?: Snippet;
	} = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let pressed = $state(false);
	let regularImg: HTMLImageElement | undefined = $state(undefined);
	let pressedImg: HTMLImageElement | undefined = $state(undefined);

	const activeDef = $derived(pressed ? bigButtonPressedDef : bigButtonRegularDef);
	const activeInsets = $derived(
		variant === 'big' ? bigButtonInsets : variant === 'small' ? smallButtonInsets : tinyButtonInsets
	);

	const canvasWidth = $derived(
		width ?? (variant === 'big' ? 256 : variant === 'small' ? 192 : tinyButtonRect.w * scale)
	);
	const canvasHeight = $derived(
		height ?? (variant === 'big' ? 192 : variant === 'small' ? 224 : tinyButtonRect.h * scale)
	);

	const hitLeft = $derived(activeInsets.left * scale);
	const hitTop = $derived(activeInsets.top * scale);
	const hitWidth = $derived(canvasWidth - (activeInsets.left + activeInsets.right) * scale);
	const hitHeight = $derived(canvasHeight - (activeInsets.top + activeInsets.bottom) * scale);

	const idleOffset = $derived(scale * 10);
	const pressedOffset = $derived(scale * 3.5);

	const contentTopInset = $derived(
		variant === 'tiny' ? activeInsets.top : variant === 'small' ? 10 : bigButtonContentInsets.top
	);
	const contentBottomInset = $derived(
		variant === 'tiny'
			? activeInsets.bottom
			: variant === 'small'
				? 10
				: bigButtonContentInsets.bottom
	);
	const contentLeftInset = $derived(variant === 'tiny' ? activeInsets.left : 0);
	const contentRightInset = $derived(variant === 'tiny' ? activeInsets.right : 0);

	const contentWidth = $derived(
		variant === 'small' ? hitWidth : hitWidth - contentLeftInset * scale - contentRightInset * scale
	);
	const contentLeft = $derived(
		variant === 'small' ? hitLeft : hitLeft + (hitWidth - contentWidth) / 2
	);
	const contentHeight = $derived(
		hitHeight -
			contentTopInset * scale -
			contentBottomInset * scale +
			(variant === 'tiny' ? 0 : idleOffset)
	);
	const contentTop = $derived(
		variant === 'tiny'
			? hitTop + (hitHeight - contentHeight) / 2
			: hitTop + contentTopInset * scale - (pressed ? pressedOffset : idleOffset)
	);

	$effect(() => {
		if (variant === 'big') {
			const urls = bigButtonImages[color];
			loadImage(urls.regular).then((img) => (regularImg = img));
			loadImage(urls.pressed).then((img) => (pressedImg = img));
		} else if (variant === 'small') {
			const key = `${color}_${shape}` as const;
			const urls = smallButtonImages[key];
			loadImage(urls.regular).then((img) => (regularImg = img));
			loadImage(urls.pressed).then((img) => (pressedImg = img));
		} else {
			const key = `${color}_${shape}` as const;
			loadImage(tinyButtonImages[key]).then((img) => (regularImg = img));
		}
	});

	$effect(() => {
		if (!canvasEl) return;
		const ctx = preparePixelCanvas(canvasEl, canvasWidth, canvasHeight);
		if (!ctx) return;

		const img = pressed && pressedImg ? pressedImg : regularImg;
		if (!img) return;

		if (variant === 'big') {
			drawNineSlice(ctx, img, activeDef, canvasWidth, canvasHeight, scale);
		} else if (variant === 'small') {
			const spriteW = smallButtonRect.w * scale;
			const spriteH = smallButtonRect.h * scale;
			const offsetX = (canvasWidth - spriteW) / 2;
			const offsetY = (canvasHeight - spriteH) / 2;
			drawSingleSprite(ctx, img, smallButtonRect, scale, offsetX, offsetY);
		} else {
			const spriteW = tinyButtonRect.w * scale;
			const spriteH = tinyButtonRect.h * scale;
			const offsetX = (canvasWidth - spriteW) / 2;
			const offsetY = (canvasHeight - spriteH) / 2;
			drawSingleSprite(ctx, img, tinyButtonRect, scale, offsetX, offsetY);
		}
	});

	function onPointerDown() {
		if (disabled) return;
		pressed = true;
	}

	function onPointerUp() {
		pressed = false;
	}

	function onPointerLeave() {
		pressed = false;
	}

	function onKeyDown(e: KeyboardEvent) {
		if (disabled) return;
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			pressed = true;
		}
	}

	function onKeyUp(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === ' ') {
			pressed = false;
			if (type === 'submit') {
				const form = canvasEl?.closest('form');
				if (form) form.requestSubmit();
			}
			onclick?.(e);
		}
	}

	function handleClick(e: MouseEvent) {
		if (disabled) return;
		if (type === 'submit') {
			const form = canvasEl?.closest('form');
			if (form) form.requestSubmit();
		}
		onclick?.(e);
	}
</script>

<div
	class="relative inline-block"
	style:width="{canvasWidth}px"
	style:height="{canvasHeight}px"
	style:filter={variant === 'tiny' && pressed ? 'brightness(0.8)' : 'none'}
>
	<canvas
		bind:this={canvasEl}
		class="pointer-events-none absolute inset-0 block"
		style="image-rendering: pixelated;"
	></canvas>
	<div
		role="button"
		tabindex={disabled ? -1 : 0}
		aria-disabled={disabled}
		class="absolute select-none"
		class:opacity-50={disabled}
		class:cursor-pointer={!disabled}
		class:cursor-not-allowed={disabled}
		style:left="{hitLeft}px"
		style:top="{hitTop}px"
		style:width="{hitWidth}px"
		style:height="{hitHeight}px"
		onpointerdown={onPointerDown}
		onpointerup={onPointerUp}
		onpointerleave={onPointerLeave}
		onkeydown={onKeyDown}
		onkeyup={onKeyUp}
		onclick={handleClick}
	>
		{#if children}
			<div
				class="absolute z-10 flex items-center justify-center overflow-hidden"
				style:left="{contentLeft - hitLeft}px"
				style:top="{contentTop - hitTop}px"
				style:width="{contentWidth}px"
				style:height="{contentHeight}px"
			>
				{@render children()}
			</div>
		{/if}
	</div>
</div>
