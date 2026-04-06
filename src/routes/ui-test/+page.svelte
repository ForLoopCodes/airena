<script lang="ts">
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import UIRibbon from '$lib/components/ui/UIRibbon.svelte';
	import UIBar from '$lib/components/ui/UIBar.svelte';
	import UIInputField from '$lib/components/ui/UIInputField.svelte';
	import UISelect from '$lib/components/ui/UISelect.svelte';
	import ResizableUiShowcase from '$lib/components/ui/ResizableUiShowcase.svelte';

	import type { RibbonColor } from '$lib/components/ui/uiTypes';

	let barValue = $state(0.5);
	let inputValue = $state('');
	let selectValue = $state('option1');

	const selectOptions = [
		{ label: 'Option 1', value: 'option1' },
		{ label: 'Option 2', value: 'option2' },
		{ label: 'Option 3', value: 'option3' }
	];

	const ribbonColors: RibbonColor[] = ['teal', 'red', 'yellow', 'purple', 'gray'];
</script>

<div class="min-h-screen bg-gray-900 p-8 text-white">
	<h1 class="mb-8 text-2xl font-bold">UI Elements Sprite Test</h1>

	<!-- Big Buttons -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Big Buttons</h2>
		<div class="flex flex-wrap items-start gap-4">
			<UIButton
				variant="big"
				color="blue"
				width={360}
				height={140}
				onclick={() => alert('Blue clicked!')}
			>
				<span class="font-alagard text-xl text-white drop-shadow">Play</span>
			</UIButton>
			<UIButton
				variant="big"
				color="red"
				width={360}
				height={140}
				onclick={() => alert('Red clicked!')}
			>
				<span class="font-alagard text-xl text-white drop-shadow">Fight</span>
			</UIButton>
			<UIButton variant="big" color="blue" width={360} height={140} disabled>
				<span class="font-alagard text-xl text-white drop-shadow">Disabled</span>
			</UIButton>
		</div>
	</section>

	<!-- Small Buttons -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Small Buttons</h2>
		<div class="flex flex-wrap justify-center gap-4">
			<UIButton variant="small" color="blue" shape="round" width={224}>
				<span class="font-alagard text-white drop-shadow">Settings</span>
			</UIButton>
			<UIButton variant="small" color="blue" shape="square" width={224}>
				<span class="font-alagard text-white drop-shadow">Options</span>
			</UIButton>
			<UIButton variant="small" color="red" shape="round" width={224}>
				<span class="font-alagard text-white drop-shadow">Exit</span>
			</UIButton>
			<UIButton variant="small" color="red" shape="square" width={224}>
				<span class="font-alagard text-white drop-shadow">Delete</span>
			</UIButton>
		</div>
	</section>

	<!-- Tiny Buttons -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Tiny Buttons</h2>
		<div class="flex flex-wrap items-start gap-4">
			<UIButton variant="tiny" color="blue" shape="round" width={160}>
				<span class="font-alagard text-sm text-white drop-shadow">OK</span>
			</UIButton>
			<UIButton variant="tiny" color="blue" shape="square" width={160}>
				<span class="font-alagard text-sm text-white drop-shadow">Yes</span>
			</UIButton>
			<UIButton variant="tiny" color="red" shape="round" width={160}>
				<span class="font-alagard text-sm text-white drop-shadow">No</span>
			</UIButton>
			<UIButton variant="tiny" color="red" shape="square" width={160}>
				<span class="font-alagard text-sm text-white drop-shadow">X</span>
			</UIButton>
		</div>
	</section>

	<!-- Banner -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Banner</h2>
		<UIBanner width={600} height={450}>
			<span class="text-center font-alagard text-xl text-amber-900 drop-shadow"
				>Welcome to<br />Eval Arena!</span
			>
		</UIBanner>
	</section>

	<!-- Big Ribbons -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Big Ribbons</h2>
		<div class="flex flex-col gap-4">
			{#each ribbonColors as color (color)}
				<UIRibbon size="big" {color} width={550}>
					<span class="font-alagard text-2xl text-white drop-shadow">{color}</span>
				</UIRibbon>
			{/each}
		</div>
	</section>

	<!-- Small Ribbons -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Small Ribbons</h2>
		<div class="flex flex-col gap-3">
			{#each ribbonColors as color (color)}
				<div class="flex gap-4">
					<UIRibbon size="small" {color} variant="regular" width={430}>
						<span class="font-alagard text-lg text-white drop-shadow">{color} regular</span>
					</UIRibbon>
					<UIRibbon size="small" {color} variant="small" width={430}>
						<span class="font-alagard text-lg text-white drop-shadow">{color} small</span>
					</UIRibbon>
				</div>
			{/each}
		</div>
	</section>

	<!-- Bars -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Input Fields</h2>
		<div class="mb-4 flex flex-col gap-4">
			<UIInputField bind:value={inputValue} placeholder="Enter your name..." width={400} />
			<UIInputField placeholder="Disabled field" disabled width={400} />
		</div>

		<h2 class="mb-4 text-xl">Select</h2>
		<div class="mb-4 flex flex-col gap-4">
			<UISelect bind:value={selectValue} options={selectOptions} width={400} />
			<UISelect options={selectOptions} disabled width={400} />
		</div>

		<h2 class="mb-4 text-xl">Bars</h2>
		<div class="mb-4 flex items-center gap-4">
			<label class="text-sm">
				Value:
				<input type="range" min="0" max="1" step="0.01" bind:value={barValue} class="ml-2" />
				{Math.round(barValue * 100)}%
			</label>
		</div>
		<div class="flex flex-col gap-4">
			<div>
				<p class="mb-1 text-sm text-gray-400">Big Bar</p>
				<UIBar size="big" value={barValue} width={300} />
			</div>
			<div>
				<p class="mb-1 text-sm text-gray-400">Small Bar</p>
				<UIBar size="small" value={barValue} width={300} />
			</div>
		</div>
	</section>

	<!-- Scale Comparison -->
	<section class="mb-12">
		<h2 class="mb-4 text-xl">Scale Comparison</h2>
		<div class="flex flex-wrap items-end gap-4">
			<div>
				<p class="mb-1 text-sm text-gray-400">1x</p>
				<UIButton variant="big" color="blue" scale={1} width={160} height={120}>
					<span class="font-alagard text-xs text-white">1x</span>
				</UIButton>
			</div>
			<div>
				<p class="mb-1 text-sm text-gray-400">2x</p>
				<UIButton variant="big" color="blue" scale={2} width={256} height={192}>
					<span class="font-alagard text-sm text-white">2x</span>
				</UIButton>
			</div>
			<div>
				<p class="mb-1 text-sm text-gray-400">3x</p>
				<UIButton variant="big" color="blue" scale={3} width={384} height={288}>
					<span class="font-alagard text-white">3x</span>
				</UIButton>
			</div>
		</div>
	</section>

	<ResizableUiShowcase />
</div>
