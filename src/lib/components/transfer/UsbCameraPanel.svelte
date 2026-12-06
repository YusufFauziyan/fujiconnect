<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { z } from 'zod';
	import Check from '@lucide/svelte/icons/check';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import Usb from '@lucide/svelte/icons/usb';
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { slide } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Progress } from '#lib/components/ui/progress/index.js';
	import Panel from '#lib/components/layout/Panel.svelte';
	import FeatureLabel from '#lib/components/layout/FeatureLabel.svelte';
	import CameraPhotoViewer from './CameraPhotoViewer.svelte';
	import DatePicker from '#lib/components/form/DatePicker.svelte';
	import { photos } from '#lib/stores/photos.svelte.js';
	import { logger } from '#lib/stores/logs.svelte.js';
	import type { PhotoRecord } from '#lib/services/storage/photo-db.js';
	import {
		bridgeFile,
		bridgePhotos,
		bridgeStatus,
		bridgeThumbUrl,
		type BridgePhoto,
		type BridgeQuality,
		type BridgeStatus
	} from '#lib/services/camera/usb-bridge.js';
	import { groupPhotos } from '#lib/utils/photos.js';
	import { downloadBlob } from '#lib/utils/download.js';
	import { readLocal, writeLocal } from '#lib/utils/local.js';
	import { withCrossfade } from '#lib/utils/theme.js';

	let { onImported }: { onImported?: (records: PhotoRecord[]) => void } = $props();

	const COLS_KEY = 'fujiconnect.cameraGridCols';
	const MIN_COLS = 2;
	const MAX_COLS = 8;

	let phase = $state<'checking' | 'offline' | 'no-camera' | 'ready' | 'error'>('checking');
	let info = $state<BridgeStatus['camera']>(null);
	let error = $state<string | null>(null);
	let list = $state<BridgePhoto[] | null>(null);
	let selecting = $state(false);
	let selected = $state<string[]>([]);
	let tries = $state<Record<string, number>>({});
	let progress = $state<{ label: string; done: number; total: number } | null>(null);
	// Import / Download as the original file or as a compressed JPEG of about 2–4 MB.
	let quality = $state<BridgeQuality>(
		readLocal('fujiconnect.cameraQuality', z.enum(['original', 'compressed']), 'original')
	);
	$effect(() => writeLocal('fujiconnect.cameraQuality', quality));
	let folded = $state<string[]>([]); // collapsed day keys
	let viewing = $state<number | null>(null);
	let cols = $state(readLocal(COLS_KEY, z.number().int().min(MIN_COLS).max(MAX_COLS), 4));

	let day = $state(''); // YYYY-MM-DD, '' = every day
	const localDay = (p: BridgePhoto) => {
		const d = new Date(p.mtime * 1000);
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	};
	const photoDays = $derived(new Set((list ?? []).map(localDay)));
	const shown = $derived(day ? (list ?? []).filter((p) => localDay(p) === day) : (list ?? []));
	const groups = $derived(groupPhotos(shown, 'day', (p) => new Date(p.mtime * 1000).toISOString()));
	const indexOf = $derived(new Map(shown.map((p, i) => [p.id, i])));
	const picked = $derived(new Set(selected));

	// Card names repeat over time (DSCF0001…), so name + size in KB identifies an imported photo.
	// The camera lists sizes in whole KB, so accept both roundings of the exact byte count.
	const inLibrary = $derived(
		new Set(
			photos.items.flatMap((p) => [
				`${p.name}:${Math.floor(p.size / 1024)}`,
				`${p.name}:${Math.ceil(p.size / 1024)}`
			])
		)
	);
	const imported = (p: BridgePhoto) => inLibrary.has(`${p.name}:${p.size / 1024}`);

	onMount(() => void check());

	async function check() {
		phase = 'checking';
		error = null;
		try {
			const s = await bridgeStatus();
			if (!s) return void (phase = 'offline');
			if (!s.connected) return void (phase = 'no-camera');
			info = s.camera;
			phase = 'ready';
			list = null;
			list = await bridgePhotos();
			logger.info('usb', `${info?.model}: ${list.length} photos on the card.`);
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			phase = 'error';
			logger.error('usb', error);
		}
	}

	function setCols(n: number) {
		const next = Math.min(MAX_COLS, Math.max(MIN_COLS, n));
		if (next === cols) return;
		withCrossfade(() => (cols = next));
		writeLocal(COLS_KEY, next);
	}

	/** Pinch on a touch screen or trackpad (ctrl+wheel) changes the column count, like Photos. */
	function pinch(node: HTMLElement) {
		let wheel = 0;
		let lastStep = 0;
		const step = (dir: 1 | -1) => {
			if (Date.now() - lastStep < 250) return;
			lastStep = Date.now();
			setCols(cols + dir);
		};
		const onWheel = (e: WheelEvent) => {
			if (!e.ctrlKey) return;
			e.preventDefault(); // stop the browser's page zoom
			wheel += e.deltaY;
			if (Math.abs(wheel) > 40) {
				step(wheel > 0 ? 1 : -1);
				wheel = 0;
			}
		};
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- gesture bookkeeping, never rendered
		const pts = new Map<number, { x: number; y: number }>();
		let base = 0;
		const dist = () => {
			const [a, b] = [...pts.values()];
			return Math.hypot(a.x - b.x, a.y - b.y);
		};
		const down = (e: PointerEvent) => {
			if (e.pointerType !== 'touch') return;
			pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (pts.size === 2) base = dist();
		};
		const move = (e: PointerEvent) => {
			if (!pts.has(e.pointerId)) return;
			pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (pts.size !== 2 || !base) return;
			const ratio = dist() / base;
			if (ratio > 1.3 || ratio < 0.77) {
				step(ratio > 1 ? -1 : 1); // spread fingers = bigger photos = fewer columns
				base = dist();
			}
		};
		const up = (e: PointerEvent) => {
			pts.delete(e.pointerId);
			if (pts.size < 2) base = 0;
		};
		node.addEventListener('wheel', onWheel, { passive: false });
		node.addEventListener('pointerdown', down);
		node.addEventListener('pointermove', move);
		for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const)
			node.addEventListener(t, up);
		return () => {
			node.removeEventListener('wheel', onWheel);
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', move);
			for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const)
				node.removeEventListener(t, up);
		};
	}

	function tap(p: BridgePhoto) {
		if (!selecting) return void (viewing = indexOf.get(p.id) ?? null);
		selected = selected.includes(p.id) ? selected.filter((s) => s !== p.id) : [...selected, p.id];
	}

	const toggleDay = (key: string) =>
		(folded = folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key]);

	/** Select (or clear) every photo of one day; turns select mode on. */
	function selectDay(day: BridgePhoto[]) {
		selecting = true;
		const ids = day.map((p) => p.id);
		selected = ids.every((id) => picked.has(id))
			? selected.filter((id) => !ids.includes(id))
			: [...new Set([...selected, ...ids])];
	}

	function retryThumb(id: string) {
		const n = tries[id] ?? 0;
		// The bridge may still be fetching it (e.g. right after it restarted): keep retrying, slower
		// over time, instead of leaving an empty tile.
		setTimeout(() => (tries[id] = n + 1), Math.min(2000 + n * 1000, 10_000));
	}

	/** Copies originals from the camera, one at a time, into the library or the Downloads folder. */
	async function transfer(queue: BridgePhoto[], mode: 'import' | 'download') {
		if (!queue.length || progress) return;
		const label = mode === 'import' ? 'Importing' : 'Downloading';
		progress = { label, done: 0, total: queue.length };
		const records: PhotoRecord[] = [];
		let skipped = 0;
		let failed = 0;
		for (const p of queue) {
			try {
				const file = await bridgeFile(p, quality);
				if (mode === 'download') downloadBlob(file, file.name);
				else {
					const r = await photos.importFiles([file], 'camera');
					records.push(...r.imported);
					skipped += r.skipped.length;
					failed += r.failed.length;
				}
			} catch (e) {
				failed++;
				logger.error('usb', `${p.name}: ${e instanceof Error ? e.message : String(e)}`);
			}
			progress = { label, done: progress.done + 1, total: queue.length };
		}
		progress = null;
		const ok = mode === 'import' ? records.length : queue.length - failed;
		const s = (n: number) => (n === 1 ? '' : 's');
		if (mode === 'import') onImported?.(records);
		if (ok)
			toast.success(
				mode === 'import'
					? `Imported ${ok} photo${s(ok)} from the camera.`
					: `Downloaded ${ok} photo${s(ok)} (${quality}).`
			);
		if (skipped) toast.info(`${skipped} already in your library, skipped.`);
		if (failed) toast.error(`${failed} photo${s(failed)} failed. See Diagnostics.`);
		if (ok && selecting) {
			selected = [];
			selecting = false;
		}
	}

	const chosen = () => (list ?? []).filter((p) => selected.includes(p.id));

	const steps = [
		['Install gphoto2 once', 'brew install gphoto2'],
		['Start the bridge in the project folder', 'pnpm bridge'],
		['Connect the camera with USB', 'Camera: PC connection mode → card reader / file mode']
	];
	const iconBtn =
		'grid size-11 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40';
</script>

<Panel
	title={phase === 'ready' && info ? info.model : 'USB camera'}
	description={phase === 'ready' && list
		? `${list.length} photos on the card · newest first`
		: 'Import straight from the camera over a USB cable (computer only).'}
>
	{#snippet actions()}
		{#if phase === 'ready'}<FeatureLabel kind="Available" />{:else}<Usb
				class="size-5 text-muted-foreground"
				aria-hidden="true"
			/>{/if}
	{/snippet}

	{#if phase === 'checking'}
		<p class="flex items-center gap-2 text-sm text-muted-foreground">
			<Loader class="size-4 animate-spin" /> Looking for the USB bridge…
		</p>
	{:else if phase === 'offline' || phase === 'no-camera' || phase === 'error'}
		<p class="text-sm">
			{#if phase === 'offline'}
				The USB bridge is not running. Browsers cannot talk to a camera over USB, so a small helper
				on this computer does it; photos never leave the computer.
			{:else if phase === 'no-camera'}
				The bridge is running but no camera was found.
			{:else}
				<span class="text-destructive">{error}</span>
			{/if}
		</p>
		<ol class="mt-3 space-y-2 text-sm">
			{#each steps as [label, cmd], i (label)}
				<li class="rounded-xl bg-muted/60 px-3 py-2">
					<span class="text-muted-foreground">{i + 1}. {label}</span>
					<code class="mt-0.5 block font-mono text-xs">{cmd}</code>
				</li>
			{/each}
		</ol>
		<Button class="mt-4 h-10 rounded-full px-4" onclick={check}>Check again</Button>
	{:else if !list}
		<p class="flex items-center gap-2 text-sm text-muted-foreground">
			<Loader class="size-4 animate-spin" /> Reading the card…
		</p>
	{:else if list.length === 0}
		<p class="text-sm text-muted-foreground">The card has no photos.</p>
	{:else}
		<!-- Toolbar: date filter, grid zoom, select mode -->
		<div class="mb-3 flex flex-wrap items-center gap-2">
			<DatePicker
				class="min-w-44 flex-1"
				aria-label="Show photos from one day"
				placeholder="All dates"
				value={day}
				onChange={(v) => (day = v)}
				isEnabled={(ymd) => photoDays.has(ymd)}
				defaultMonth={list[0] ? localDay(list[0]) : undefined}
			/>
			<div class="flex items-center">
				<button
					type="button"
					class={iconBtn}
					aria-label="Smaller photos"
					disabled={cols >= MAX_COLS}
					onclick={() => setCols(cols + 1)}
				>
					<ZoomOut class="size-5" />
				</button>
				<span class="w-6 text-center text-xs text-muted-foreground tabular-nums" title="Columns">
					{cols}
				</span>
				<button
					type="button"
					class={iconBtn}
					aria-label="Bigger photos"
					disabled={cols <= MIN_COLS}
					onclick={() => setCols(cols - 1)}
				>
					<ZoomIn class="size-5" />
				</button>
			</div>
			<Button
				variant={selecting ? 'secondary' : 'outline'}
				class="h-10 rounded-full px-4"
				disabled={!!progress}
				onclick={() => {
					selecting = !selecting;
					selected = [];
				}}
			>
				{selecting ? 'Cancel' : 'Select'}
			</Button>
		</div>

		{#if selecting}
			<div
				class="mb-2 inline-flex rounded-full bg-muted p-1 text-sm"
				role="radiogroup"
				aria-label="Import and download size"
			>
				{#each [['original', 'Original'], ['compressed', 'Compressed · 2–4 MB']] as const as [value, label] (value)}
					<button
						type="button"
						role="radio"
						aria-checked={quality === value}
						class={[
							'h-9 rounded-full px-3 transition-colors',
							quality === value ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground'
						]}
						onclick={() => (quality = value)}
					>
						{label}
					</button>
				{/each}
			</div>
			<div class="mb-3 flex flex-wrap items-center gap-2">
				<Button
					class="h-10 rounded-full px-4"
					disabled={!selected.length || !!progress}
					onclick={() => transfer(chosen(), 'import')}
				>
					Import {selected.length || ''}
				</Button>
				<Button
					variant="outline"
					class="h-10 rounded-full px-4"
					disabled={!selected.length || !!progress}
					onclick={() => transfer(chosen(), 'download')}
				>
					Download {selected.length || ''}
				</Button>
				<Button
					variant="ghost"
					class="h-10 rounded-full px-3"
					disabled={!!progress}
					onclick={() =>
						(selected = selected.length === shown.length ? [] : shown.map((p) => p.id))}
				>
					{selected.length === shown.length ? 'Clear' : `Select all ${shown.length}`}
				</Button>
			</div>
		{:else}
			<p class="mb-3 text-xs text-muted-foreground">
				{shown.length} photo{shown.length === 1 ? '' : 's'} · tap to open · pinch to resize
			</p>
		{/if}

		{#if progress}
			<div class="mb-3 space-y-1.5">
				<Progress value={(progress.done / progress.total) * 100} />
				<p class="text-xs text-muted-foreground">
					{progress.label}
					{progress.done} of {progress.total}… keep the camera connected.
				</p>
			</div>
		{/if}

		<div {@attach pinch} class="touch-pan-y">
			{#each groups as g (g.key)}
				{@const isFolded = folded.includes(g.key)}
				{@const allOn = g.photos.every((p) => picked.has(p.id))}
				<!-- content-visibility skips layout and paint for day sections far off screen. -->
				<section class="day-section mb-4">
					<div class="mb-1 flex items-center gap-2">
						<button
							type="button"
							class="flex min-h-11 flex-1 items-center gap-1.5 text-left text-sm font-medium"
							aria-expanded={!isFolded}
							onclick={() => toggleDay(g.key)}
						>
							<ChevronDown
								class={[
									'size-4 text-muted-foreground transition-transform duration-300',
									isFolded && '-rotate-90'
								]}
							/>
							{g.label}
							<span class="font-normal text-muted-foreground">· {g.photos.length}</span>
						</button>
						<Button
							variant="ghost"
							class="h-9 rounded-full px-3 text-primary"
							disabled={!!progress}
							onclick={() => selectDay(g.photos)}
						>
							{allOn ? 'Deselect' : 'Select all'}
						</Button>
					</div>
					{#if !isFolded}
						<ul
							transition:slide={{ duration: prefersReducedMotion.current ? 0 : 280 }}
							class="grid"
							style:grid-template-columns="repeat({cols}, minmax(0, 1fr))"
							style:gap={cols > 5 ? '2px' : '6px'}
						>
							{#each g.photos as p (p.id)}
								{@const on = picked.has(p.id)}
								<li>
									<button
										type="button"
										class={[
											'relative block aspect-square w-full overflow-hidden bg-muted transition-[scale,box-shadow] active:scale-95',
											cols > 5 ? 'rounded-sm' : 'rounded-lg',
											on && 'ring-3 ring-primary'
										]}
										aria-pressed={selecting ? on : undefined}
										aria-label="{p.name}{imported(p) ? ' (already in library)' : ''}"
										disabled={!!progress && selecting}
										onclick={() => tap(p)}
									>
										<img
											src={bridgeThumbUrl(p.id, tries[p.id])}
											alt=""
											loading="lazy"
											decoding="async"
											class="size-full object-cover"
											onerror={() => retryThumb(p.id)}
										/>
										{#if on}
											<span
												class="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"
											>
												<Check class="size-3.5" />
											</span>
										{:else if imported(p) && cols <= 5}
											<span
												class="absolute right-1 bottom-1 rounded-full bg-black/60 px-1.5 text-[0.6rem] text-white"
											>
												In library
											</span>
										{/if}
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/each}
		</div>

		<div class="mt-2 flex justify-center">
			<Button variant="ghost" class="h-10 rounded-full px-4" disabled={!!progress} onclick={check}>
				Refresh from camera
			</Button>
		</div>
	{/if}
</Panel>

<CameraPhotoViewer
	photos={shown}
	bind:index={viewing}
	busy={!!progress}
	bind:quality
	onDownload={(p) => transfer([p], 'download')}
	onImport={(p) => transfer([p], 'import')}
/>

<style>
	.day-section {
		content-visibility: auto;
		contain-intrinsic-size: auto 480px;
	}
</style>
