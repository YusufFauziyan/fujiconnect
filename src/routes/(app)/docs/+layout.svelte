<script lang="ts">
	import ListTree from '@lucide/svelte/icons/list-tree';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import DocsNav from '#lib/components/docs/DocsNav.svelte';
	import DocsSearch from '#lib/components/docs/DocsSearch.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	let menuOpen = $state(false);
</script>

<div class="min-w-0">
	<div class="mb-5 flex gap-2">
		<div class="flex-1"><DocsSearch /></div>
		<button
			type="button"
			class="inline-flex h-10 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm"
			onclick={() => (menuOpen = true)}
			aria-haspopup="dialog"
			aria-expanded={menuOpen}
		>
			<ListTree class="size-4" aria-hidden="true" /> Contents
		</button>
	</div>
	{@render children()}
</div>

<Sheet.Root bind:open={menuOpen}>
	<Sheet.Content
		side="bottom"
		class="max-h-[80dvh] rounded-t-2xl px-3 pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))]"
	>
		<Sheet.Header class="px-3 pt-0"><Sheet.Title>Documentation</Sheet.Title></Sheet.Header>
		<div class="overflow-y-auto px-1"><DocsNav onNavigate={() => (menuOpen = false)} /></div>
	</Sheet.Content>
</Sheet.Root>
