<script lang="ts">
	import type { TutorialController } from './tutorialController.svelte.js';
	import type { HighlightRegion, TooltipPosition } from './types.js';

	let { controller }: { controller: TutorialController } = $props();

	let highlightRect = $state<{ top: number; left: number; width: number; height: number } | null>(
		null
	);

	function measureRegion(region: HighlightRegion): void {
		if (region === 'none' || region === 'game-board') {
			highlightRect = null;
			return;
		}
		const el = document.querySelector(`[data-tutorial-region="${region}"]`);
		if (!el) {
			highlightRect = null;
			return;
		}
		const rect = el.getBoundingClientRect();
		highlightRect = {
			top: rect.top,
			left: rect.left,
			width: rect.width,
			height: rect.height
		};
	}

	$effect(() => {
		const step = controller.currentStep;
		if (!step) return;
		// Small delay to allow DOM to settle after feeding events
		const timeout = setTimeout(() => measureRegion(step.highlight), 50);
		return () => clearTimeout(timeout);
	});

	function tooltipStyle(position: TooltipPosition): string {
		if (position === 'center' || !highlightRect) {
			return 'top: 50%; left: 50%; transform: translate(-50%, -50%);';
		}
		const r = highlightRect;
		const pad = 12;
		switch (position) {
			case 'top':
				return `bottom: ${window.innerHeight - r.top + pad}px; left: ${r.left + r.width / 2}px; transform: translateX(-50%);`;
			case 'bottom':
				return `top: ${r.top + r.height + pad}px; left: ${r.left + r.width / 2}px; transform: translateX(-50%);`;
			case 'left':
				return `top: ${r.top + r.height / 2}px; right: ${window.innerWidth - r.left + pad}px; transform: translateY(-50%);`;
			case 'right':
				return `top: ${r.top + r.height / 2}px; left: ${r.left + r.width + pad}px; transform: translateY(-50%);`;
		}
	}

	function clipPath(): string {
		if (!highlightRect) return '';
		const r = highlightRect;
		const p = 4; // padding around highlight
		return `polygon(
			0% 0%, 0% 100%, 100% 100%, 100% 0%, 0% 0%,
			${r.left - p}px ${r.top - p}px,
			${r.left + r.width + p}px ${r.top - p}px,
			${r.left + r.width + p}px ${r.top + r.height + p}px,
			${r.left - p}px ${r.top + r.height + p}px,
			${r.left - p}px ${r.top - p}px
		)`;
	}
</script>

{#if controller.currentStep}
	{@const step = controller.currentStep}

	<!-- Dark backdrop with cutout -->
	<div
		class="pointer-events-none fixed inset-0 z-20"
		style:background-color={highlightRect ? 'transparent' : 'rgba(0,0,0,0.6)'}
	>
		{#if highlightRect}
			<div
				class="absolute inset-0 bg-black/60"
				style:clip-path={clipPath()}
			></div>
			<!-- Highlight border -->
			<div
				class="absolute rounded-lg border-2 border-yellow-400/80"
				style:top="{highlightRect.top - 4}px"
				style:left="{highlightRect.left - 4}px"
				style:width="{highlightRect.width + 8}px"
				style:height="{highlightRect.height + 8}px"
			></div>
		{:else}
			<div class="absolute inset-0 bg-black/60"></div>
		{/if}
	</div>

	<!-- Tooltip -->
	<div
		class="pointer-events-auto fixed z-30 w-80 max-w-[90vw] rounded-lg border border-white/10 bg-black/90 p-4 shadow-xl backdrop-blur-sm"
		style={tooltipStyle(step.tooltipPosition)}
	>
		<div class="mb-1 font-alagard text-[10px] tracking-wider text-yellow-400/70 uppercase">
			{step.phase}
		</div>
		<h3 class="mb-2 font-alagard text-lg text-white">{step.title}</h3>
		<p class="mb-4 text-sm leading-relaxed text-white/80">{step.body}</p>

		<div class="flex items-center justify-between">
			<span class="font-mono text-xs text-white/40">
				{controller.stepNumber}/{controller.totalSteps}
			</span>
			<div class="flex items-center gap-2">
				{#if controller.currentStepIndex > 0}
					<button
						onclick={() => controller.back()}
						class="rounded border border-white/20 px-3 py-1.5 font-alagard text-xs text-white/70 transition-colors hover:bg-white/10 hover:text-white"
					>
						BACK
					</button>
				{/if}
				{#if controller.currentStepIndex < controller.totalSteps - 1}
					<button
						onclick={() => controller.next()}
						class="rounded border border-yellow-400/30 bg-yellow-600 px-4 py-1.5 font-alagard text-xs text-white transition-colors hover:bg-yellow-500"
					>
						NEXT
					</button>
				{:else}
					<a
						href="/login"
						class="rounded border border-blue-400/30 bg-blue-600 px-4 py-1.5 font-alagard text-xs text-white transition-colors hover:bg-blue-500"
					>
						SIGN UP
					</a>
				{/if}
			</div>
		</div>

		{#if controller.currentStepIndex < controller.totalSteps - 1}
			<button
				onclick={() => controller.skip()}
				class="mt-2 block w-full text-center font-mono text-[10px] text-white/30 transition-colors hover:text-white/60"
			>
				skip tutorial
			</button>
		{/if}
	</div>
{/if}
