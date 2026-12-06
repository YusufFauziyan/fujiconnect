<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { docSections, docs } from '#lib/docs/index.js';

	let { onNavigate }: { onNavigate?: () => void } = $props();
</script>

<nav class="space-y-5" aria-label="Documentation">
	{#each docSections as section (section)}
		<div>
			<p
				class="px-3 pb-1.5 text-[0.7rem] font-medium tracking-wide text-muted-foreground/70 uppercase"
			>
				{section}
			</p>
			<ul class="space-y-0.5">
				{#each docs.filter((d) => d.section === section) as d (d.slug)}
					{@const href = resolve('/(app)/docs/[slug]', { slug: d.slug })}
					{@const active = page.url.pathname === href}
					<li>
						<a
							{href}
							onclick={onNavigate}
							aria-current={active ? 'page' : undefined}
							class={[
								'block rounded-full px-3 py-1.5 text-sm transition-colors',
								active
									? 'bg-primary-soft font-medium text-primary'
									: 'text-muted-foreground hover:bg-muted hover:text-foreground'
							]}
						>
							{d.title}
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</nav>
