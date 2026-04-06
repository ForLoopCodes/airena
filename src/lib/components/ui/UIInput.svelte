<script lang="ts">
	import UIBar from './UIBar.svelte';

	let {
		value = $bindable(''),
		placeholder = '',
		disabled = false,
		width = 300,
		oninput
	}: {
		value?: string;
		placeholder?: string;
		disabled?: boolean;
		width?: number;
		oninput?: (value: string) => void;
	} = $props();

	function handleInput(e: Event) {
		const target = e.target as HTMLInputElement;
		value = target.value;
		oninput?.(target.value);
	}
</script>

<div class="relative inline-block" style:width="{width}px" style:height="40px">
	<UIBar size="big" value={1} {width} />
	<input
		type="text"
		{disabled}
		{placeholder}
		bind:value
		oninput={handleInput}
		class="absolute inset-0 w-full bg-transparent px-4 font-alagard text-sm text-white placeholder-white/40 focus:outline-none"
	/>
</div>
