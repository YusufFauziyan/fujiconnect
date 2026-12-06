<script lang="ts">
	import { Dialog } from 'bits-ui';
	import X from '@lucide/svelte/icons/x';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import {
		bridgeOriginalUrl,
		bridgePreviewUrl,
		bridgeThumbUrl,
		type BridgePhoto,
		type BridgeQuality
	} from '#lib/services/camera/usb-bridge.js';
	import { readExif } from '#lib/services/storage/photo-import.js';
	import type { PhotoExif } from '#lib/services/storage/photo-db.js';
	import { formatBytes, formatDateTime, formatExposure } from '#lib/utils/photos.js';
	import { clampPan, zoomAt, ZOOM_NONE, type ZoomView } from '#lib/utils/zoom.js';

	let {
		photos,
		index = $bindable<number | null>(null),
		busy = false,
		quality = $bindable<BridgeQuality>('original'),
		onDownload,
		onImport
	}: {
		photos: BridgePhoto[];
		index?: number | null;
		busy?: boolean;
		quality?: BridgeQuality;
		onDownload: (p: BridgePhoto) => void;
		onImport: (p: BridgePhoto) => void;
	} = $props();

	const photo = $derived(index === null ? null : (photos[index] ?? null));
	let loaded = $state<string | null>(null);
	let failed = $state(false);
	let exif = $state<{ id: string; data?: PhotoExif } | null>(null);

	// ---------- zoom ----------
	/** Past this zoom the 2048 px preview gets soft, so the full-resolution original is loaded. */
	const HI_RES_AT = 1.8;
	let view = $state<ZoomView>(ZOOM_NONE);
	let animate = $state(false); // smooth for taps and buttons, direct while pinching or dragging
	let hiRes = $state<string | null>(null); // photo id whose original was requested
	let hiResLoaded = $state<string | null>(null);
	let stage = $state<HTMLElement>();
	let previewImg = $state<HTMLImageElement>();

	/** Size of the photo as fitted on screen (object-contain), for pan limits. */
	function fitted() {
		const cw = stage?.clientWidth ?? 0;
		const ch = stage?.clientHeight ?? 0;
		const nw = previewImg?.naturalWidth || cw;
		const nh = previewImg?.naturalHeight || ch;
		const k = Math.min(cw / nw, ch / nh) || 1;
		return [nw * k, nh * k] as const;
	}

	function zoomBy(factor: number, clientX?: number, clientY?: number, smooth = true) {
		if (!stage) return;
		const r = stage.getBoundingClientRect();
		const px = (clientX ?? r.left + r.width / 2) - r.left - r.width / 2;
		const py = (clientY ?? r.top + r.height / 2) - r.top - r.height / 2;
		animate = smooth;
		view = zoomAt(view, factor, px, py, ...fitted());
	}

	function toggleZoom(clientX?: number, clientY?: number) {
		if (view.s === 1) return zoomBy(2.5, clientX, clientY);
		animate = true;
		view = ZOOM_NONE;
	}

	$effect(() => {
		if (view.s >= HI_RES_AT && photo && hiRes !== photo.id) hiRes = photo.id;
	});

	/** Pinch (touch), drag to pan, double-tap to zoom, wheel / trackpad pinch, swipe to change photo. */
	function gestures(node: HTMLElement) {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- gesture bookkeeping, never rendered
		const pts = new Map<number, { x: number; y: number }>();
		let pinch: { d: number; s: number } | null = null;
		let start: { x: number; y: number } | null = null;
		let lastTap = 0;
		const dist = () => {
			const [a, b] = [...pts.values()];
			return Math.hypot(a.x - b.x, a.y - b.y);
		};

		const down = (e: PointerEvent) => {
			if ((e.target as Element).closest('button')) return;
			pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (pts.size === 1) start = { x: e.clientX, y: e.clientY };
			if (pts.size === 2) {
				pinch = { d: dist(), s: view.s };
				start = null;
			}
		};
		const move = (e: PointerEvent) => {
			const prev = pts.get(e.pointerId);
			if (!prev) return;
			pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (pinch && pts.size === 2) {
				const [a, b] = [...pts.values()];
				const target = (pinch.s * dist()) / pinch.d;
				zoomBy(target / view.s, (a.x + b.x) / 2, (a.y + b.y) / 2, false);
			} else if (pts.size === 1 && view.s > 1) {
				animate = false;
				view = clampPan(
					{ s: view.s, x: view.x + e.clientX - prev.x, y: view.y + e.clientY - prev.y },
					...fitted()
				);
			}
		};
		const up = (e: PointerEvent) => {
			if (!pts.delete(e.pointerId)) return;
			if (pts.size < 2) pinch = null;
			if (!start || pts.size) return;
			const dx = e.clientX - start.x;
			const dy = e.clientY - start.y;
			start = null;
			if (Math.hypot(dx, dy) <= 10) {
				// Double tap / double click toggles zoom at that point.
				if (Date.now() - lastTap < 300) {
					toggleZoom(e.clientX, e.clientY);
					lastTap = 0;
				} else lastTap = Date.now();
			} else if (view.s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
				go(dx < 0 ? 1 : -1);
			}
		};
		const wheel = (e: WheelEvent) => {
			e.preventDefault(); // trackpad pinch arrives as ctrl+wheel; stop the page zoom
			zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX, e.clientY, false);
		};

		node.addEventListener('pointerdown', down);
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', up);
		node.addEventListener('wheel', wheel, { passive: false });
		return () => {
			node.removeEventListener('pointerdown', down);
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', up);
			node.removeEventListener('wheel', wheel);
		};
	}

	// New photo: back to fit, no error.
	$effect(() => {
		void photo?.id;
		failed = false;
		animate = false;
		view = ZOOM_NONE;
	});

	// Once this photo is on screen: read its EXIF and warm the bridge's cache for the neighbours.
	$effect(() => {
		if (index === null || !photo || loaded !== photo.id) return;
		const id = photo.id;
		if (exif?.id !== id) {
			exif = { id };
			void fetch(bridgePreviewUrl(id))
				.then((r) => r.blob())
				.then(readExif)
				.then((r) => {
					if (exif?.id === id) exif = { id, data: r.exif };
				})
				.catch(() => {});
		}
		if (photos.length < 2) return;
		for (const d of [1, -1])
			new Image().src = bridgePreviewUrl(photos[(index + d + photos.length) % photos.length].id);
	});

	const exposure = $derived.by(() => {
		const e = exif && photo && exif.id === photo.id ? exif.data : undefined;
		if (!e) return null;
		const ev = e.exposureCompensation;
		return {
			main: [
				e.fNumber ? `f/${e.fNumber}` : '',
				formatExposure(e.exposureTime) ?? '',
				e.iso ? `ISO ${e.iso}` : '',
				e.focalLength ? `${Math.round(e.focalLength * 10) / 10} mm` : '',
				ev !== undefined ? `${ev > 0 ? '+' : ev < 0 ? '−' : '±'}${Math.abs(ev)} EV` : ''
			].filter(Boolean),
			gear: [e.model, e.lens].filter(Boolean).join(' · ')
		};
	});

	/** Filmstrip like Finder's: a window of neighbours so it never asks the camera for every thumbnail. */
	const STRIP_SIDE = 20;
	const strip = $derived.by(() => {
		if (index === null) return [];
		const lo = Math.max(0, index - STRIP_SIDE);
		return photos.slice(lo, index + STRIP_SIDE + 1).map((p, i) => ({ p, i: lo + i }));
	});

	function stripCurrent(node: HTMLElement, current: boolean) {
		const show = (on: boolean) =>
			on && node.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
		show(current);
		return { update: show };
	}

	const go = (d: number) => {
		if (index === null || photos.length === 0) return;
		index = (index + d + photos.length) % photos.length;
	};

	function onKey(e: KeyboardEvent) {
		if (index === null) return;
		if (e.key === 'ArrowRight') go(1);
		else if (e.key === 'ArrowLeft') go(-1);
		else if (e.key === '+' || e.key === '=') zoomBy(1.5);
		else if (e.key === '-') zoomBy(1 / 1.5);
		else if (e.key === '0') toggleZoom();
	}

	const btn =
		'grid size-11 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none disabled:opacity-40';
	const img = 'absolute inset-0 size-full object-contain select-none';
	const pill =
		'absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs whitespace-nowrap text-white/80';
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
				<header
					class="relative z-10 flex items-center gap-1 bg-black/60 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))]"
				>
					<Dialog.Close class={btn} aria-label="Close viewer"><X class="size-5" /></Dialog.Close>
					<div class="min-w-0 flex-1 px-2">
						<Dialog.Title class="truncate text-sm font-medium">{photo.name}</Dialog.Title>
						<Dialog.Description class="truncate text-xs text-white/60">
							{formatDateTime(new Date(photo.mtime * 1000).toISOString())} · {formatBytes(
								photo.size
							)}
						</Dialog.Description>
					</div>
					<button
						type="button"
						class={btn}
						aria-label={view.s > 1 ? 'Zoom out' : 'Zoom in'}
						title="Zoom (or pinch, double-tap, scroll)"
						onclick={() => toggleZoom()}
					>
						{#if view.s > 1}<ZoomOut class="size-5" />{:else}<ZoomIn class="size-5" />{/if}
					</button>
					<button
						type="button"
						class="h-8 rounded-full border border-white/25 px-2.5 text-xs text-white/85 hover:bg-white/10"
						title="Size used by Import and Download (tap to switch)"
						onclick={() => (quality = quality === 'original' ? 'compressed' : 'original')}
					>
						{quality === 'original' ? 'Original' : 'Compressed'}
					</button>
					<button
						type="button"
						class={btn}
						aria-label="Import to library"
						title="Import to library"
						disabled={busy}
						onclick={() => onImport(photo)}
					>
						<ImagePlus class="size-5" />
					</button>
					<button
						type="button"
						class={btn}
						aria-label="Download"
						title="Download"
						disabled={busy}
						onclick={() => onDownload(photo)}
					>
						<Download class="size-5" />
					</button>
				</header>

				<div
					bind:this={stage}
					{@attach gestures}
					class="relative min-h-0 flex-1 touch-none overflow-hidden"
					role="group"
					aria-label="Photo. Pinch or double-tap to zoom, swipe for the next one"
				>
					<div
						class={[
							'absolute inset-0 will-change-transform',
							animate && 'transition-transform duration-200 ease-out motion-reduce:transition-none'
						]}
						style:transform="translate({view.x}px, {view.y}px) scale({view.s})"
					>
						<!-- Thumbnail first, then the preview fades in over it, then (when zoomed) the original. -->
						{#key photo.id}
							<!-- Placeholder only until the preview arrives; it is not rotated, so never left behind. -->
							{#if loaded !== photo.id}
								<img
									src={bridgeThumbUrl(photo.id)}
									alt=""
									class="{img} opacity-40 blur-md"
									aria-hidden="true"
									draggable="false"
								/>
							{/if}
							<img
								bind:this={previewImg}
								src={bridgePreviewUrl(photo.id)}
								alt={photo.name}
								draggable="false"
								class={[
									img,
									'transition-opacity duration-300',
									loaded === photo.id ? 'opacity-100' : 'opacity-0'
								]}
								onload={() => (loaded = photo.id)}
								onerror={() => (failed = true)}
							/>
							{#if hiRes === photo.id}
								<img
									src={bridgeOriginalUrl(photo.id)}
									alt=""
									aria-hidden="true"
									draggable="false"
									class={[
										img,
										'transition-opacity duration-300',
										hiResLoaded === photo.id ? 'opacity-100' : 'opacity-0'
									]}
									onload={() => (hiResLoaded = photo.id)}
								/>
							{/if}
						{/key}
					</div>
					{#if loaded !== photo.id && !failed}
						<span class={pill}><Loader class="size-3.5 animate-spin" /> Loading from camera…</span>
					{:else if failed}
						<span class={pill}>Preview unavailable. Download the original instead.</span>
					{:else if hiRes === photo.id && hiResLoaded !== photo.id}
						<span class={pill}>
							<Loader class="size-3.5 animate-spin" /> Loading full resolution…
						</span>
					{/if}
					{#if photos.length > 1 && view.s === 1}
						<button
							type="button"
							class="{btn} absolute top-1/2 left-2 -translate-y-1/2 bg-black/40 max-sm:hidden"
							aria-label="Previous photo"
							onclick={() => go(-1)}
						>
							<ChevronLeft class="size-6" />
						</button>
						<button
							type="button"
							class="{btn} absolute top-1/2 right-2 -translate-y-1/2 bg-black/40 max-sm:hidden"
							aria-label="Next photo"
							onclick={() => go(1)}
						>
							<ChevronRight class="size-6" />
						</button>
					{/if}
				</div>

				<footer
					class="relative z-10 space-y-0.5 bg-black/60 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center"
				>
					{#if photos.length > 1}
						<div
							class="-mx-4 mb-1.5 flex [scrollbar-width:none] gap-1 overflow-x-auto px-4 pb-1"
							role="listbox"
							aria-label="Photos"
						>
							{#each strip as { p, i } (p.id)}
								<button
									type="button"
									role="option"
									aria-selected={i === index}
									aria-label={p.name}
									class={[
										'size-12 shrink-0 overflow-hidden rounded-md bg-white/10 transition-opacity',
										i === index ? 'ring-2 ring-white' : 'opacity-50 hover:opacity-90'
									]}
									use:stripCurrent={i === index}
									onclick={() => (index = i)}
								>
									<img
										src={bridgeThumbUrl(p.id)}
										alt=""
										loading="lazy"
										draggable="false"
										class="size-full object-cover"
									/>
								</button>
							{/each}
						</div>
					{/if}
					{#if exposure}
						<p class="text-sm font-medium tabular-nums">{exposure.main.join('  ·  ')}</p>
						{#if exposure.gear}<p class="text-xs text-white/60">{exposure.gear}</p>{/if}
					{/if}
					<p class="text-xs text-white/45">
						{(index ?? 0) + 1} of {photos.length} · on the camera{view.s > 1
							? ` · ${Math.round(view.s * 10) / 10}×`
							: ''}
					</p>
				</footer>
			{/if}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
