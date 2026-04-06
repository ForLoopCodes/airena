# UI Elements

Pixel art UI components built from sprite sheets. Each component renders to a small `<canvas>` for pixel-perfect sprites, with a DOM overlay for text/children content.

All components live in `src/lib/components/ui/`.

## UIButton

Buttons come in three sizes. Big buttons are resizable (9-slice), small and tiny are fixed-size single sprites.

```svelte
<script lang="ts">
	import UIButton from '$lib/components/ui/UIButton.svelte';
</script>

<!-- Big button (default) — resizable via width/height -->
<UIButton color="blue" onclick={() => console.log('clicked')}>
	<span class="font-bold text-white">Play</span>
</UIButton>

<!-- Small button — fixed size, needs color + shape -->
<UIButton variant="small" color="red" shape="square" onclick={handleClick} />

<!-- Tiny button — smallest, no pressed sprite (CSS brightness on press) -->
<UIButton variant="tiny" color="blue" shape="round" onclick={handleClick} />

<!-- Disabled state -->
<UIButton color="red" disabled>
	<span class="text-white">Locked</span>
</UIButton>
```

### Props

| Prop       | Type                                       | Default   | Description                             |
| ---------- | ------------------------------------------ | --------- | --------------------------------------- |
| `variant`  | `'big' \| 'small' \| 'tiny'`               | `'big'`   | Button size variant                     |
| `color`    | `'blue' \| 'red'`                          | `'blue'`  | Color theme                             |
| `shape`    | `'round' \| 'square'`                      | `'round'` | Shape (small/tiny only)                 |
| `scale`    | `number`                                   | `2`       | Pixel scale multiplier                  |
| `width`    | `number`                                   | `256`     | Canvas width in px (big only)           |
| `height`   | `number`                                   | `192`     | Canvas height in px (big only)          |
| `disabled` | `boolean`                                  | `false`   | Disables interaction, reduces opacity   |
| `onclick`  | `(e: MouseEvent \| KeyboardEvent) => void` | —         | Click/keyboard handler                  |
| `children` | `Snippet`                                  | —         | Content rendered over the button center |

### Notes

- Big buttons swap between regular and pressed 9-slice sprites on pointer down, creating a visual push-down effect.
- Small buttons swap between regular and pressed single sprites.
- Tiny buttons have no pressed sprite — a CSS `brightness(0.8)` filter is applied on press.
- All variants support keyboard interaction (Enter/Space) and have `role="button"` + `tabindex`.
- Small/tiny sizes are determined by the sprite dimensions times `scale` — `width`/`height` props are ignored.

---

## UIBanner

A decorative panel with asymmetric borders, good for dialog boxes or title cards.

```svelte
<script lang="ts">
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
</script>

<UIBanner width={500} height={350}>
	<span class="text-xl font-bold text-amber-900">Welcome!</span>
</UIBanner>
```

### Props

| Prop       | Type      | Default | Description                        |
| ---------- | --------- | ------- | ---------------------------------- |
| `scale`    | `number`  | `2`     | Pixel scale multiplier             |
| `width`    | `number`  | `480`   | Total width in px                  |
| `height`   | `number`  | `400`   | Total height in px                 |
| `children` | `Snippet` | —       | Content centered inside the banner |

### Notes

- The banner has asymmetric borders — left/top/right/bottom insets differ. Content is automatically centered within the inner area.
- Stretches cleanly at any size thanks to 9-slice rendering.

---

## UIRibbon

Horizontal ribbon labels, available in two sizes and five colors.

```svelte
<script lang="ts">
	import UIRibbon from '$lib/components/ui/UIRibbon.svelte';
</script>

<!-- Big ribbon -->
<UIRibbon size="big" color="teal" width={400}>
	<span class="font-bold text-white">Victory!</span>
</UIRibbon>

<!-- Small ribbon (two height variants) -->
<UIRibbon size="small" color="red" variant="regular" width={280}>
	<span class="text-sm text-white">Player 1</span>
</UIRibbon>

<UIRibbon size="small" color="purple" variant="small" width={280}>
	<span class="text-sm text-white">Score</span>
</UIRibbon>
```

### Props

| Prop       | Type                                                | Default     | Description                         |
| ---------- | --------------------------------------------------- | ----------- | ----------------------------------- |
| `size`     | `'big' \| 'small'`                                  | `'big'`     | Ribbon size                         |
| `color`    | `'teal' \| 'red' \| 'yellow' \| 'purple' \| 'gray'` | `'teal'`    | Ribbon color                        |
| `variant`  | `'regular' \| 'small'`                              | `'regular'` | Height variant (small ribbons only) |
| `scale`    | `number`                                            | `2`         | Pixel scale multiplier              |
| `width`    | `number`                                            | `320`       | Total width in px                   |
| `children` | `Snippet`                                           | —           | Content centered in the ribbon      |

### Notes

- Height is fixed per variant (determined by the sprite row height times `scale`). Only width stretches.
- The `variant` prop only applies when `size="small"` — big ribbons have a single height per color.

---

## UIBar

Progress/health bars with a 3-slice frame and a fill layer underneath.

```svelte
<script lang="ts">
	import UIBar from '$lib/components/ui/UIBar.svelte';
</script>

<!-- Big bar at 75% -->
<UIBar size="big" value={0.75} width={300} />

<!-- Small bar at 50% -->
<UIBar size="small" value={0.5} width={200} />

<!-- Reactive bar bound to state -->
<UIBar size="big" value={health / maxHealth} width={250} />
```

### Props

| Prop    | Type               | Default | Description                   |
| ------- | ------------------ | ------- | ----------------------------- |
| `size`  | `'big' \| 'small'` | `'big'` | Bar thickness                 |
| `value` | `number`           | `1`     | Fill amount, 0 to 1 (clamped) |
| `scale` | `number`           | `2`     | Pixel scale multiplier        |
| `width` | `number`           | `256`   | Total width in px             |

### Notes

- `value` is clamped to 0–1. Pass `0` for empty, `1` for full.
- Height is fixed (determined by the base sprite height times `scale`).
- The fill is drawn first, then the 3-slice frame overlays it — the transparent interior of the frame reveals the fill beneath.

---

## Low-Level Components

For custom UI elements not covered by the wrappers above, you can use the generic slice components directly.

### NineSlicePanel

Renders any sprite sheet as a resizable 9-slice panel.

```svelte
<script lang="ts">
	import NineSlicePanel from '$lib/components/ui/NineSlicePanel.svelte';
	import type { NineSliceDef } from '$lib/components/ui/uiTypes';

	const myDef: NineSliceDef = { tl, top, tr, left, center, right, bl, bottom, br };
</script>

<NineSlicePanel imageSrc="/my-sprite.png" def={myDef} scale={2} width={300} height={200}>
	<p>Content here</p>
</NineSlicePanel>
```

### ThreeSliceStrip

Renders any sprite sheet as a horizontally stretchable 3-slice strip.

```svelte
<script lang="ts">
	import ThreeSliceStrip from '$lib/components/ui/ThreeSliceStrip.svelte';
	import type { ThreeSliceHDef } from '$lib/components/ui/uiTypes';

	const myDef: ThreeSliceHDef = { left, center, right };
</script>

<ThreeSliceStrip imageSrc="/my-sprite.png" def={myDef} scale={2} width={400}>
	<span>Label</span>
</ThreeSliceStrip>
```

---

## Scale

All components default to `scale={2}` (2x pixel art scaling). This means each source pixel renders as a 2x2 block on screen.

- `scale={1}` — native resolution (small, crisp)
- `scale={2}` — default, good for most screens
- `scale={3}` — large, good for hero elements

The `<canvas>` elements use `image-rendering: pixelated` to prevent blurring.

---

## Test Page

Navigate to `/ui-test` in dev to see all variants rendered in a grid with interactive controls.
