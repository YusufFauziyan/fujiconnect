<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		actions,
		class: className = '',
		children
	}: {
		title?: string;
		description?: string;
		actions?: Snippet;
		class?: string;
		children: Snippet;
	} = $props();
</script>

<section class="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5 {className}">
	{#if title || actions}
		<div class="mb-4 flex items-start gap-3">
			<div class="min-w-0 flex-1">
				{#if title}<h2 class="font-medium">{title}</h2>{/if}
				{#if description}<p class="mt-0.5 text-sm text-muted-foreground">{description}</p>{/if}
			</div>
			{#if actions}{@render actions()}{/if}
		</div>
	{/if}
	{@render children()}
</section>
