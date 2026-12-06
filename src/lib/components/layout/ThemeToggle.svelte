<script lang="ts">
	import { mode, toggleMode } from 'mode-watcher';
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import { withCrossfade } from '#lib/utils/theme.js';

	let { class: className = '' }: { class?: string } = $props();
	const dark = $derived(mode.current === 'dark');
	const label = $derived(dark ? 'Switch to light mode' : 'Switch to dark mode');
</script>

<!-- mode-watcher persists the choice in localStorage, so it survives reloads. -->
<button
	type="button"
	onclick={() => withCrossfade(toggleMode)}
	aria-label={label}
	title={label}
	class="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none {className}"
>
	{#if dark}<Sun class="size-[1.1rem]" />{:else}<Moon class="size-[1.1rem]" />{/if}
</button>
