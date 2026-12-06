<script lang="ts">
	import { resolve } from '$app/paths';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import { docSections, docs, plainText } from '#lib/docs/index.js';
</script>

<PageHeader
	title="Documentation"
	description="Guides, compatibility notes, troubleshooting and the technical architecture."
/>

<div class="space-y-8">
	{#each docSections as section (section)}
		<section>
			<h2 class="mb-3 text-sm font-medium text-muted-foreground">{section}</h2>
			<ul class="stagger grid gap-3 sm:grid-cols-2">
				{#each docs.filter((d) => d.section === section) as d (d.slug)}
					<li>
						<a
							href={resolve('/(app)/docs/[slug]', { slug: d.slug })}
							class="group flex h-full flex-col rounded-2xl border border-border bg-card p-4 shadow-card transition-colors hover:border-primary/40"
						>
							<span class="flex items-center justify-between font-medium">
								{d.title}
								<ArrowRight
									class="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
									aria-hidden="true"
								/>
							</span>
							<span class="mt-1 line-clamp-2 text-sm text-muted-foreground">
								{plainText(d.markdown).replace(d.title, '').slice(0, 160)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>
