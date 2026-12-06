<script lang="ts">
	import { controlCls } from '#lib/components/form/control.js';
	import { resolve } from '$app/paths';
	import Search from '@lucide/svelte/icons/search';
	import { searchDocs } from '#lib/docs/index.js';

	let { onNavigate }: { onNavigate?: () => void } = $props();
	let query = $state('');
	const hits = $derived(searchDocs(query));
</script>

<div class="relative">
	<label class="relative block">
		<span class="sr-only">Search documentation</span>
		<Search
			class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
			aria-hidden="true"
		/>
		<input
			bind:value={query}
			type="search"
			placeholder="Search docs"
			class={[controlCls, 'h-11 pr-3 pl-9 max-sm:text-base']}
			aria-controls="docs-search-results"
		/>
	</label>
	{#if query.trim()}
		<div
			id="docs-search-results"
			class="absolute inset-x-0 top-12 z-30 max-h-96 overflow-y-auto rounded-2xl border border-border bg-popover p-1.5 shadow-card"
			role="listbox"
			aria-label="Search results"
		>
			{#if hits.length === 0}
				<p class="px-3 py-2 text-sm text-muted-foreground">No results for “{query}”.</p>
			{:else}
				{#each hits as h (h.doc.slug)}
					<a
						role="option"
						aria-selected="false"
						href={resolve('/(app)/docs/[slug]', { slug: h.doc.slug })}
						onclick={() => {
							query = '';
							onNavigate?.();
						}}
						class="block rounded-xl px-3 py-2 hover:bg-muted"
					>
						<span class="block text-sm font-medium">{h.doc.title}</span>
						<span class="line-clamp-2 text-xs text-muted-foreground">{h.snippet}</span>
					</a>
				{/each}
			{/if}
		</div>
	{/if}
</div>
