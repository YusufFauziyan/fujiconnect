<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Circle from '@lucide/svelte/icons/circle';
	import type { PhotoRecord } from '#lib/services/storage/photo-db.js';
	import PhotoThumb from './PhotoThumb.svelte';

	let {
		photos,
		selecting = false,
		selected = $bindable(new Set<string>()),
		density = 'comfortable',
		onOpen
	}: {
		photos: PhotoRecord[];
		selecting?: boolean;
		selected?: Set<string>;
		density?: 'comfortable' | 'compact';
		onOpen?: (photo: PhotoRecord) => void;
	} = $props();

	function toggle(id: string) {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- copied, then assigned immutably
		const next = new Set(selected);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		selected = next;
	}
</script>

<ul
	class={[
		'grid gap-1.5 sm:gap-2',
		density === 'compact' ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-4'
	]}
>
	{#each photos as p (p.id)}
		{@const isSelected = selected.has(p.id)}
		<li class="relative aspect-square overflow-hidden rounded-lg bg-muted">
			<button
				type="button"
				class="group block size-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
				aria-label={selecting
					? `${isSelected ? 'Deselect' : 'Select'} ${p.name}`
					: `Open ${p.name}`}
				aria-pressed={selecting ? isSelected : undefined}
				onclick={() => (selecting ? toggle(p.id) : onOpen?.(p))}
			>
				<PhotoThumb
					photo={p}
					class={[
						'transition-transform duration-300 group-hover:scale-[1.03]',
						isSelected && 'scale-90 rounded-md'
					]
						.filter(Boolean)
						.join(' ')}
				/>
				{#if p.source === 'camera'}
					<span
						class="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[0.6rem] text-white"
					>
						Camera
					</span>
				{/if}
				{#if selecting}
					<span class="absolute top-1.5 right-1.5 text-white drop-shadow">
						{#if isSelected}<CircleCheck class="size-5 fill-primary" />{:else}<Circle
								class="size-5"
							/>{/if}
					</span>
				{/if}
			</button>
		</li>
	{/each}
</ul>
