<script lang="ts">
	import { resolve } from '$app/paths';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.doc.title} · FujiConnect Docs</title>
</svelte:head>

<div class="grid gap-10">
	<article class="min-w-0">
		<p class="text-sm text-muted-foreground">{data.doc.section}</p>
		<h1 class="mt-1 text-3xl font-semibold tracking-tight">{data.doc.title}</h1>

		{#if data.toc.length > 1}
			<details class="mt-5 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
				<summary class="cursor-pointer font-medium">On this page</summary>
				<ul class="mt-2 space-y-1">
					{#each data.toc as t (t.id)}
						<li class={t.level === 3 ? 'pl-3' : ''}>
							<a href="#{t.id}" class="text-muted-foreground hover:text-foreground">{t.text}</a>
						</li>
					{/each}
				</ul>
			</details>
		{/if}

		<!-- Bundled, trusted markdown rendered at build time. -->
		<div class="doc-content mt-4">
			<!-- eslint-disable-next-line svelte/no-at-html-tags -->
			{@html data.html}
		</div>

		<nav
			class="mt-12 grid gap-3 border-t border-border pt-6 sm:grid-cols-2"
			aria-label="Article navigation"
		>
			{#if data.prev}
				<a
					href={resolve('/(app)/docs/[slug]', { slug: data.prev.slug })}
					class="rounded-2xl border border-border p-4 transition-colors hover:border-primary/40"
				>
					<span class="flex items-center gap-1 text-xs text-muted-foreground">
						<ArrowLeft class="size-3.5" /> Previous
					</span>
					<span class="mt-1 block font-medium">{data.prev.title}</span>
				</a>
			{:else}<span></span>{/if}
			{#if data.next}
				<a
					href={resolve('/(app)/docs/[slug]', { slug: data.next.slug })}
					class="rounded-2xl border border-border p-4 text-right transition-colors hover:border-primary/40"
				>
					<span class="flex items-center justify-end gap-1 text-xs text-muted-foreground">
						Next <ArrowRight class="size-3.5" />
					</span>
					<span class="mt-1 block font-medium">{data.next.title}</span>
				</a>
			{/if}
		</nav>
	</article>
</div>
