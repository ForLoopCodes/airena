<script lang="ts">
	import type {
		SceneRenderData,
		RenderConfig,
		LoadedAtlas,
		Camera,
		PlacedSprite
	} from '$lib/game/types';
	import { getRegisteredAtlasNames, getAtlasConfig } from '$lib/game/atlas';
	import { loadImage } from '$lib/game/imageLoader';
	import { renderTileMap, clearCanvas } from '$lib/game/canvasRenderer';
	import { updateAnimation } from '$lib/game/spriteAnimator';
	import { drawSprite, drawDecoration } from '$lib/game/spriteRenderer';
	import {
		loadCloudImages,
		createCloudField,
		updateClouds,
		drawClouds,
		type CloudInstance
	} from '$lib/game/cloudOverlay';

	type UnitLabelOverlay = {
		unitId: string;
		name: string;
		hp: number;
		maxHp: number;
		team: 'A' | 'B';
	};

	type ScreenUnitOverlay = UnitLabelOverlay & {
		left: number;
		top: number;
		width: number;
		hpPct: number;
	};

	let {
		scene,
		sprites = [],
		tileDisplaySize = 64,
		autoPan = false,
		getFocusPosition = null,
		unitLabels = [],
		onUnitClick,
		onFrame,
		class: className = ''
	}: {
		scene: SceneRenderData;
		sprites?: PlacedSprite[];
		tileDisplaySize?: number;
		autoPan?: boolean;
		getFocusPosition?: (() => { x: number; y: number } | null) | null;
		unitLabels?: UnitLabelOverlay[];
		onUnitClick?: (unitId: string | null) => void;
		onFrame?: (deltaMs: number) => void;
		class?: string;
	} = $props();

	let containerEl: HTMLDivElement | undefined = $state(undefined);
	let canvasEl: HTMLCanvasElement | undefined = $state(undefined);
	let atlases: Map<string, LoadedAtlas> | undefined = $state(undefined);

	let canvasWidth = $state(0);
	let canvasHeight = $state(0);

	let cloudImages: HTMLImageElement[] = $state([]);
	let clouds: CloudInstance[] = $state([]);

	let camera: Camera = $state({ x: 0, y: 0 });
	let dragging = $state(false);
	let pointerDownX = $state(0);
	let pointerDownY = $state(0);
	let dragStartX = $state(0);
	let dragStartY = $state(0);
	let cameraStartX = $state(0);
	let cameraStartY = $state(0);
	let unitOverlayBars = $state<ScreenUnitOverlay[]>([]);

	// Auto-pan velocity in px/sec
	let panVx = $state(10);
	let panVy = $state(7);

	const renderConfig: RenderConfig = $derived({
		tileDisplaySize,
		canvasWidth,
		canvasHeight
	});

	const mapPixelWidth = $derived(scene.groundMap.width * tileDisplaySize);
	const mapPixelHeight = $derived(scene.groundMap.height * tileDisplaySize);

	const spriteSortY = (sprite: PlacedSprite): number =>
		sprite.sortY ?? sprite.y + sprite.height / 2 + tileDisplaySize / 2;

	function clampCamera(x: number, y: number): Camera {
		return {
			x: Math.max(0, Math.min(x, mapPixelWidth - canvasWidth)),
			y: Math.max(0, Math.min(y, mapPixelHeight - canvasHeight))
		};
	}

	// Track whether user is manually dragging (disables panTarget lerp)
	let userDragging = $state(false);

	function onMouseDown(e: MouseEvent) {
		if (autoPan) return;
		e.preventDefault();
		dragging = true;
		userDragging = true;
		pointerDownX = e.clientX;
		pointerDownY = e.clientY;
		dragStartX = e.clientX;
		dragStartY = e.clientY;
		cameraStartX = camera.x;
		cameraStartY = camera.y;
	}

	function onMouseMove(e: MouseEvent) {
		if (autoPan || !dragging) return;
		const dx = dragStartX - e.clientX;
		const dy = dragStartY - e.clientY;
		camera = clampCamera(cameraStartX + dx, cameraStartY + dy);
	}

	function pickUnitAtClientPosition(clientX: number, clientY: number): string | null {
		if (!canvasEl) return null;

		const rect = canvasEl.getBoundingClientRect();
		const localX = clientX - rect.left;
		const localY = clientY - rect.top;

		if (localX < 0 || localY < 0 || localX > rect.width || localY > rect.height) return null;

		const worldX = localX + camera.x;
		const worldY = localY + camera.y;

		let selectedId: string | null = null;
		let selectedSortY = -Infinity;

		for (const sprite of sprites) {
			if (!sprite.unitId) continue;
			if (
				worldX < sprite.x ||
				worldX > sprite.x + sprite.width ||
				worldY < sprite.y ||
				worldY > sprite.y + sprite.height
			) {
				continue;
			}

			const sortY = spriteSortY(sprite);
			if (sortY > selectedSortY) {
				selectedSortY = sortY;
				selectedId = sprite.unitId;
			}
		}

		return selectedId;
	}

	function updateUnitOverlayBars() {
		if (!unitLabels.length || canvasWidth === 0 || canvasHeight === 0) {
			unitOverlayBars = [];
			return;
		}

		const labelsById = new Map(unitLabels.map((label) => [label.unitId, label] as const));
		const nextBars: ScreenUnitOverlay[] = [];

		for (const sprite of sprites) {
			if (!sprite.unitId) continue;

			const label = labelsById.get(sprite.unitId);
			if (!label) continue;

			const centerX = sprite.x - camera.x + sprite.width / 2;
			const spriteCenterY = sprite.y - camera.y + sprite.height / 2;
			const width = 88;
			const left = Math.max(4, Math.min(canvasWidth - width - 4, centerX - width / 2));
			const top = Math.max(4, spriteCenterY - 50);

			nextBars.push({
				...label,
				left,
				top,
				width,
				hpPct: Math.max(0, Math.min(1, label.hp / Math.max(1, label.maxHp)))
			});
		}

		unitOverlayBars = nextBars;
	}

	function onMouseUp(e: MouseEvent) {
		const wasDragging = dragging;
		const dragDistance = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
		dragging = false;

		if (!wasDragging || autoPan || dragDistance > 6 || !onUnitClick) return;
		onUnitClick(pickUnitAtClientPosition(e.clientX, e.clientY));
	}

	export function getUnitScreenAnchor(unitId: string): { x: number; y: number } | null {
		const sprite = sprites.find((candidate) => candidate.unitId === unitId);
		if (!sprite) return null;
		return {
			x: sprite.x - camera.x + sprite.width / 2,
			y: sprite.y - camera.y + Math.max(6, sprite.height * 0.1)
		};
	}

	// Track whether focus just started (to reset userDragging)
	let prevHadFocus = false;

	$effect(() => {
		let cancelled = false;
		const names = getRegisteredAtlasNames();
		const entries = names
			.map((name) => {
				const config = getAtlasConfig(name);
				if (!config) return null;
				return { name, config };
			})
			.filter(
				(
					entry
				): entry is { name: string; config: NonNullable<ReturnType<typeof getAtlasConfig>> } =>
					!!entry
			);

		Promise.all([
			Promise.all(
				entries.map(async (entry) => ({ entry, image: await loadImage(entry.config.imagePath) }))
			),
			loadCloudImages()
		])
			.then(([loadedAtlasPairs, loadedClouds]) => {
				if (cancelled) return;
				atlases = new Map(
					loadedAtlasPairs.map(
						({ entry, image }) => [entry.name, { config: entry.config, image }] as const
					)
				);
				cloudImages = loadedClouds;
			})
			.catch(() => {
				if (cancelled) return;
				atlases = new Map();
				cloudImages = [];
			});

		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (mapPixelWidth > 0 && mapPixelHeight > 0 && clouds.length === 0) {
			clouds = createCloudField(mapPixelWidth, mapPixelHeight);
		}
	});

	$effect(() => {
		if (!containerEl) return;

		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			canvasWidth = entry.contentRect.width;
			canvasHeight = entry.contentRect.height;
		});
		observer.observe(containerEl);

		return () => observer.disconnect();
	});

	// Game loop: animate sprites and render everything
	$effect(() => {
		if (!canvasEl || !atlases || canvasWidth === 0 || canvasHeight === 0) return;

		let lastTimestamp = 0;
		let frameId = 0;
		const MAX_DELTA_MS = 100;

		function gameLoop(timestamp: number) {
			const rawDelta = lastTimestamp === 0 ? 0 : timestamp - lastTimestamp;
			const deltaMs = Math.min(rawDelta, MAX_DELTA_MS);
			lastTimestamp = timestamp;

			// Tick external animation controller
			onFrame?.(deltaMs);

			// Update unit sprite animations
			for (const sprite of sprites) {
				sprite.animation = updateAnimation(sprite.animation, deltaMs);
			}

			// Update decoration animations
			for (const deco of scene.decorations) {
				if (deco.animation) {
					(deco as { animation: typeof deco.animation }).animation = updateAnimation(
						deco.animation,
						deltaMs
					);
				}
			}

			// Auto-pan: drift camera and bounce off edges
			if (autoPan && deltaMs > 0) {
				const dt = deltaMs / 1000;
				const newX = camera.x + panVx * dt;
				const newY = camera.y + panVy * dt;
				const clamped = clampCamera(newX, newY);
				if (clamped.x !== newX) panVx = -panVx;
				if (clamped.y !== newY) panVy = -panVy;
				camera = clamped;
			}

			// Focus-position lerp: smoothly center on the animating unit
			const focusPos = getFocusPosition?.() ?? null;
			if (focusPos && !prevHadFocus) {
				userDragging = false;
			}
			prevHadFocus = !!focusPos;

			if (focusPos && !autoPan && !userDragging) {
				const targetCamX = focusPos.x - canvasWidth / 2;
				const targetCamY = focusPos.y - canvasHeight / 2;
				const lerpFactor = 0.08;
				const newX = camera.x + (targetCamX - camera.x) * lerpFactor;
				const newY = camera.y + (targetCamY - camera.y) * lerpFactor;
				camera = clampCamera(newX, newY);
			}

			const ctx = canvasEl!.getContext('2d');
			if (!ctx) return;

			// 1. Clear
			clearCanvas(ctx, renderConfig);

			// 2. Ground tiles
			renderTileMap(ctx, scene.groundMap, atlases!, renderConfig, camera);

			// 3. Elevation overlay
			renderTileMap(ctx, scene.elevationOverlay, atlases!, renderConfig, camera);

			// 4. Merge decorations + unit sprites, Y-sorted
			type Renderable =
				| { kind: 'decoration'; deco: (typeof scene.decorations)[number] }
				| { kind: 'sprite'; sprite: PlacedSprite };

			for (const deco of scene.decorations) {
				if (!deco.occludesSprites) {
					drawDecoration(ctx, atlases!, deco, camera);
				}
			}

			const shouldRenderSpriteBehindDecoration = (
				sprite: PlacedSprite,
				deco: (typeof scene.decorations)[number]
			): boolean => {
				if (!deco.occludesSprites) return false;

				const spriteY = spriteSortY(sprite);
				const occlusionDepth = (deco.occlusionDepthTiles ?? 1) * tileDisplaySize;
				if (spriteY > deco.sortY || spriteY < deco.sortY - occlusionDepth) return false;

				const spriteLeft = sprite.x;
				const spriteRight = sprite.x + sprite.width;
				const decoLeft = deco.x;
				const decoRight = deco.x + deco.width;

				return spriteRight > decoLeft && spriteLeft < decoRight;
			};

			const renderables: Renderable[] = [];

			for (const deco of scene.decorations) {
				if (deco.occludesSprites) {
					renderables.push({ kind: 'decoration', deco });
				}
			}

			for (const sprite of sprites) {
				renderables.push({ kind: 'sprite', sprite });
			}

			renderables.sort((a, b) => {
				if (
					a.kind === 'sprite' &&
					b.kind === 'decoration' &&
					shouldRenderSpriteBehindDecoration(a.sprite, b.deco)
				) {
					return -1;
				}

				if (
					a.kind === 'decoration' &&
					b.kind === 'sprite' &&
					shouldRenderSpriteBehindDecoration(b.sprite, a.deco)
				) {
					return 1;
				}

				const aY = a.kind === 'decoration' ? a.deco.sortY : spriteSortY(a.sprite);
				const bY = b.kind === 'decoration' ? b.deco.sortY : spriteSortY(b.sprite);
				if (aY !== bY) return aY - bY;

				if (a.kind === 'sprite' && b.kind === 'decoration' && b.deco.occludesSprites) {
					return -1;
				}

				if (a.kind === 'decoration' && b.kind === 'sprite' && a.deco.occludesSprites) {
					return 1;
				}

				return aY - bY;
			});

			for (const r of renderables) {
				if (r.kind === 'decoration') {
					drawDecoration(ctx, atlases!, r.deco, camera);
				} else {
					drawSprite(
						ctx,
						atlases!,
						r.sprite.animation,
						r.sprite.x,
						r.sprite.y,
						r.sprite.width,
						r.sprite.height,
						camera,
						r.sprite.opacity ?? 1
					);
				}
			}

			// 5. Cloud overlay (world-space, 30% opacity)
			updateClouds(clouds, deltaMs, mapPixelWidth, mapPixelHeight);
			drawClouds(ctx, clouds, cloudImages, camera.x, camera.y);

			updateUnitOverlayBars();

			frameId = requestAnimationFrame(gameLoop);
		}

		frameId = requestAnimationFrame(gameLoop);

		return () => cancelAnimationFrame(frameId);
	});
</script>

<svelte:window onmouseup={onMouseUp} onmousemove={onMouseMove} />

<div bind:this={containerEl} class="relative h-full w-full {className}">
	<canvas
		bind:this={canvasEl}
		width={canvasWidth}
		height={canvasHeight}
		class="block"
		style:cursor={autoPan ? 'default' : dragging ? 'grabbing' : 'grab'}
		onmousedown={onMouseDown}
	></canvas>
	<div class="pointer-events-none absolute inset-0">
		{#each unitOverlayBars as unit (unit.unitId)}
			<div
				class="absolute rounded border bg-black/80 px-1 py-0.5 shadow-sm backdrop-blur-sm {unit.team ===
				'A'
					? 'border-blue-500/40'
					: 'border-red-500/40'}"
				style:left="{unit.left}px"
				style:top="{unit.top}px"
				style:width="{unit.width}px"
			>
				<div class="truncate font-mono text-[9px] leading-none text-white/85">{unit.name}</div>
				<div class="mt-0.5 h-1 w-full rounded-full bg-white/10">
					<div
						class="h-full rounded-full {unit.hpPct > 0.5
							? 'bg-green-400'
							: unit.hpPct > 0.25
								? 'bg-yellow-400'
								: 'bg-red-400'}"
						style:width="{unit.hpPct * 100}%"
					></div>
				</div>
			</div>
		{/each}
	</div>
</div>
