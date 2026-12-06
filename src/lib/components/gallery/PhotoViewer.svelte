<script lang="ts">
	import { Dialog } from 'bits-ui';
	import X from '@lucide/svelte/icons/x';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Info from '@lucide/svelte/icons/info';
	import Download from '@lucide/svelte/icons/download';
	import Share from '@lucide/svelte/icons/share';
	import Trash from '@lucide/svelte/icons/trash-2';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import type { PhotoRecord } from '#lib/services/storage/photo-db.js';
	import { photos as store } from '#lib/stores/photos.svelte.js';
	import { downloadPhotos, sharePhotos, shareSupported } from '#lib/utils/photo-actions.js';
	import { formatBytes, formatDateTime, formatExposure } from '#lib/utils/photos.js';

	let {
		photos,
		index = $bindable<number | null>(null),
		onDelete
	}: {
		photos: PhotoRecord[];
		index?: number | null;
		onDelete?: (p: PhotoRecord) => void;
	} = $props();

	const photo = $derived(index === null ? null : (photos[index] ?? null));
	let url = $state<string | null>(null);
	let failed = $state(false);
	let showInfo = $state(false);
	let touchX = 0;

	// Load the original from IndexedDB; fall back to the thumbnail if the browser cannot decode it.
	$effect(() => {
		const p = photo;
		if (!p) return;
		let objectUrl: string | null = null;
		let cancelled = false;
		failed = false;
		url = store.thumbUrl(p) ?? null;
		void store.getFile(p.id).then((blob) => {
			if (cancelled || !blob) return;
			objectUrl = URL.createObjectURL(blob);
			url = objectUrl;
		});
		return () => {
			cancelled = true;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	});

	const go = (d: number) => {
		if (index === null || photos.length === 0) return;
		index = (index + d + photos.length) % photos.length;
	};

	function onKey(e: KeyboardEvent) {
		if (index === null) return;
		if (e.key === 'ArrowRight') go(1);
		if (e.key === 'ArrowLeft') go(-1);
		if (e.key === 'i') showInfo = !showInfo;
	}

	const meta = $derived(
		photo
			? ([
					['File', photo.name],
					['Size', formatBytes(photo.size)],
					['Dimensions', photo.width ? `${photo.width} × ${photo.height}` : undefined],
					['Taken', photo.takenAt ? formatDateTime(photo.takenAt) : undefined],
					['Imported', formatDateTime(photo.importedAt)],
					[
						'Source',
						photo.source === 'camera' ? 'Transferred from camera' : 'Imported from this device'
					],
					['Camera', [photo.exif?.make, photo.exif?.model].filter(Boolean).join(' ') || undefined],
					['Lens', photo.exif?.lens],
					['Focal length', photo.exif?.focalLength ? `${photo.exif.focalLength} mm` : undefined],
					['Aperture', photo.exif?.fNumber ? `f/${photo.exif.fNumber}` : undefined],
					['Shutter', formatExposure(photo.exif?.exposureTime)],
					['ISO', photo.exif?.iso?.toString()],
					[
						'Exposure comp.',
						photo.exif?.exposureCompensation !== undefined
							? `${photo.exif.exposureCompensation} EV`
							: undefined
					]
				].filter(([, v]) => v) as [string, string][])
			: []
	);

	const btn =
		'grid size-11 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none';
</script>

<svelte:window onkeydown={onKey} />

<Dialog.Root open={index !== null} onOpenChange={(o) => !o && (index = null)}>
	<Dialog.Portal>
		<Dialog.Overlay
			class="fixed inset-0 z-50 bg-black data-[state=open]:animate-in data-[state=open]:fade-in-0"
		/>
		<Dialog.Content
			class="fixed inset-0 z-50 flex flex-col text-white outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
		>
			{#if photo}
				<header class="flex items-center gap-1 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
					<Dialog.Close class={btn} aria-label="Close viewer"><X class="size-5" /></Dialog.Close>
					<div class="min-w-0 flex-1 px-2">
						<Dialog.Title class="truncate text-sm font-medium">{photo.name}</Dialog.Title>
						<Dialog.Description class="text-xs text-white/60">
							{index! + 1} of {photos.length}{photo.source === 'camera'
								? ' · From camera'
								: ' · Local import'}
						</Dialog.Description>
					</div>
					<button
						type="button"
						class={btn}
						aria-label="Photo details"
						aria-pressed={showInfo}
						onclick={() => (showInfo = !showInfo)}
					>
						<Info class="size-5" />
					</button>
					{#if shareSupported()}
						<button
							type="button"
							class={btn}
							aria-label="Share or save"
							onclick={() => sharePhotos([photo])}
						>
							<Share class="size-5" />
						</button>
					{/if}
					<button
						type="button"
						class={btn}
						aria-label="Download original"
						onclick={() => downloadPhotos([photo])}
					>
						<Download class="size-5" />
					</button>
					{#if onDelete}
						<button
							type="button"
							class="{btn} hover:text-red-300"
							aria-label="Delete from this device"
							onclick={() => onDelete(photo)}
						>
							<Trash class="size-5" />
						</button>
					{/if}
				</header>

				<div class="relative flex min-h-0 flex-1">
					<div
						class="relative flex min-w-0 flex-1 items-center justify-center p-2"
						role="presentation"
						ontouchstart={(e) => (touchX = e.touches[0].clientX)}
						ontouchend={(e) => {
							const dx = e.changedTouches[0].clientX - touchX;
							if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
						}}
					>
						{#if url && !failed}
							{#key photo.id}
								<img
									src={url}
									alt={photo.name}
									class="page-enter max-h-full max-w-full object-contain select-none"
									onerror={() => (failed = true)}
								/>
							{/key}
						{:else}
							<div class="flex flex-col items-center gap-2 text-white/60">
								<ImageOff class="size-8" />
								<p class="text-sm">
									This browser cannot display this file. You can still download it.
								</p>
							</div>
						{/if}
						{#if photos.length > 1}
							<button
								type="button"
								class="{btn} absolute left-2 bg-black/40 max-sm:hidden"
								aria-label="Previous photo"
								onclick={() => go(-1)}
							>
								<ChevronLeft class="size-6" />
							</button>
							<button
								type="button"
								class="{btn} absolute right-2 bg-black/40 max-sm:hidden"
								aria-label="Next photo"
								onclick={() => go(1)}
							>
								<ChevronRight class="size-6" />
							</button>
						{/if}
					</div>

					{#if showInfo}
						<aside
							class="absolute inset-x-0 bottom-0 max-h-[55%] overflow-y-auto rounded-t-2xl bg-neutral-900/95 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:static sm:max-h-none sm:w-80 sm:rounded-none sm:border-l sm:border-white/10"
						>
							<h2 class="mb-3 text-sm font-semibold">Details</h2>
							<dl class="space-y-2 text-sm">
								{#each meta as [k, v] (k)}
									<div class="flex justify-between gap-4">
										<dt class="text-white/55">{k}</dt>
										<dd class="text-right break-all">{v}</dd>
									</div>
								{/each}
							</dl>
							{#if !photo.exif}<p class="mt-4 text-xs text-white/50">
									No camera metadata (EXIF) was found in this file.
								</p>{/if}
						</aside>
					{/if}
				</div>
			{/if}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
