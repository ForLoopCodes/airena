<script lang="ts">
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIRibbon from '$lib/components/ui/UIRibbon.svelte';
	import UIBar from '$lib/components/ui/UIBar.svelte';
	import UIInputField from '$lib/components/ui/UIInputField.svelte';
	import UISelect from '$lib/components/ui/UISelect.svelte';
	import MouseResizablePanel from '$lib/components/ui/MouseResizablePanel.svelte';

	let resizableInputValue = $state('Resizable input');
	let resizableSelectValue = $state('option2');
	let resizableBarValue = $state(0.66);

	const selectOptions = [
		{ label: 'Option 1', value: 'option1' },
		{ label: 'Option 2', value: 'option2' },
		{ label: 'Option 3', value: 'option3' }
	];
</script>

<section class="mb-12">
	<h2 class="mb-4 text-xl">Mouse Resizable Elements</h2>
	<div class="grid gap-4 xl:grid-cols-2">
		<MouseResizablePanel
			title="Resizable Banner"
			initialWidth={760}
			initialHeight={750}
			minWidth={420}
			minHeight={390}
			maxWidth={1100}
			maxHeight={1000}
		>
			{#snippet children(width, height)}
				<UIBanner
					width={Math.max(360, Math.floor(width - 28))}
					height={Math.max(360, Math.floor(height - 28))}
				>
					<div
						class="flex h-full items-center justify-center text-center font-alagard text-amber-900"
					>
						<div>
							<p class="text-2xl">Mouse-resizable banner</p>
							<p class="mt-1 text-xs opacity-70">Drag the corner handle</p>
						</div>
					</div>
				</UIBanner>
			{/snippet}
		</MouseResizablePanel>

		<MouseResizablePanel
			title="Resizable Big Button"
			initialWidth={540}
			initialHeight={280}
			minWidth={280}
			minHeight={180}
			maxWidth={920}
			maxHeight={460}
		>
			{#snippet children(width, height)}
				<div class="flex h-full items-center justify-center">
					<UIButton
						variant="big"
						color="blue"
						width={Math.max(220, Math.floor(width - 36))}
						height={Math.max(120, Math.floor(height - 42))}
					>
						<span class="font-alagard text-xl text-white drop-shadow">Resize Me</span>
					</UIButton>
				</div>
			{/snippet}
		</MouseResizablePanel>

		<MouseResizablePanel
			title="Resizable Input + Select + Bar"
			initialWidth={560}
			initialHeight={320}
			minWidth={320}
			minHeight={220}
			maxWidth={920}
			maxHeight={520}
		>
			{#snippet children(width, _height)}
				{@const controlWidth = Math.max(220, Math.floor(width - 42))}
				<div class="flex h-full flex-col justify-center gap-3">
					<UIInputField bind:value={resizableInputValue} width={controlWidth} />
					<UISelect
						bind:value={resizableSelectValue}
						options={selectOptions}
						width={controlWidth}
					/>
					<UIBar size="big" value={resizableBarValue} width={controlWidth} />
					<input
						type="range"
						min="0"
						max="1"
						step="0.01"
						bind:value={resizableBarValue}
						class="w-full"
					/>
				</div>
			{/snippet}
		</MouseResizablePanel>

		<MouseResizablePanel
			title="Resizable Ribbon Width"
			resizeAxis="x"
			initialWidth={760}
			initialHeight={230}
			minWidth={500}
			minHeight={180}
			maxWidth={1100}
			maxHeight={280}
		>
			{#snippet children(width, _height)}
				<div class="flex h-full flex-col items-center justify-center gap-3">
					<UIRibbon size="big" color="teal" width={Math.max(280, Math.floor(width - 56))}>
						<span class="font-alagard text-xl text-white drop-shadow">Drag width</span>
					</UIRibbon>
					<UIRibbon
						size="small"
						color="red"
						variant="regular"
						width={Math.max(280, Math.floor(width - 56))}
					>
						<span class="font-alagard text-lg text-white drop-shadow">Horizontal resize</span>
					</UIRibbon>
				</div>
			{/snippet}
		</MouseResizablePanel>
	</div>
</section>
