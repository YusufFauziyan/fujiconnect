<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	let {
		icon: Icon,
		title,
		description,
		children
	}: { icon: Component; title: string; description?: string; children?: Snippet } = $props();
</script>

<div
	class="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center"
>
	<span class="mb-4 grid size-12 place-items-center rounded-2xl bg-elevated text-muted-foreground">
		<Icon class="size-5.5" aria-hidden="true" />
	</span>
	<p class="font-medium">{title}</p>
	{#if description}<p class="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>{/if}
	{#if children}<div class="mt-5 flex flex-wrap justify-center gap-2">
			{@render children()}
		</div>{/if}
</div>
