<script lang="ts">
	import ImageOff from '@lucide/svelte/icons/image-off';
	import type { PhotoRecord } from '#lib/services/storage/photo-db.js';
	import { photos } from '#lib/stores/photos.svelte.js';

	let { photo, class: className = '' }: { photo: PhotoRecord; class?: string } = $props();
	const url = $derived(photos.thumbUrl(photo));
</script>

{#if url}
	<img
		src={url}
		alt={photo.name}
		loading="lazy"
		decoding="async"
		class="size-full object-cover {className}"
	/>
{:else}
	<span
		class="grid size-full place-items-center bg-muted text-muted-foreground {className}"
		title="No preview: this browser cannot decode the file"
	>
		<ImageOff class="size-5" aria-hidden="true" />
		<span class="sr-only">{photo.name} (no preview)</span>
	</span>
{/if}
