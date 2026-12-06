<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import Search from '@lucide/svelte/icons/search';
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import SearchX from '@lucide/svelte/icons/search-x';
	import Download from '@lucide/svelte/icons/download';
	import Share from '@lucide/svelte/icons/share';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import Select from '#lib/components/form/Select.svelte';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import EmptyState from '#lib/components/layout/EmptyState.svelte';
	import ConfirmDialog from '#lib/components/layout/ConfirmDialog.svelte';
	import PhotoGrid from '#lib/components/gallery/PhotoGrid.svelte';
	import PhotoViewer from '#lib/components/gallery/PhotoViewer.svelte';
	import { photos } from '#lib/stores/photos.svelte.js';
	import { connection } from '#lib/stores/connection.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import type { PhotoRecord, PhotoSource } from '#lib/services/storage/photo-db.js';
	import {
		filterPhotos,
		formatBytes,
		groupPhotos,
		sortPhotos,
		type GroupBy,
		type SortKey
	} from '#lib/utils/photos.js';
	import { downloadPhotos, sharePhotos, shareSupported } from '#lib/utils/photo-actions.js';

	onMount(() => void photos.load());

	let query = $state('');
	let source = $state<PhotoSource | 'all'>('all');
	let selecting = $state(false);
	let selected = $state(new Set<string>());
	let viewerIndex = $state<number | null>(null);
	let pendingDelete = $state<PhotoRecord[]>([]);
	let confirmOpen = $state(false);

	// Render in pages so very large libraries stay fast; more load as the sentinel scrolls into view.
	const PAGE = 120;
	let limit = $state(PAGE);

	const sort = $derived(settings.current.gallery.sort);
	const groupBy = $derived(settings.current.gallery.groupBy);
	const results = $derived(sortPhotos(filterPhotos(photos.items, query, source), sort));
	const visible = $derived(results.slice(0, limit));
	const groups = $derived(groupPhotos(visible, sort.startsWith('taken') ? groupBy : 'none'));
	const selectedPhotos = $derived(results.filter((p) => selected.has(p.id)));
	const totalSize = $derived(photos.items.reduce((n, p) => n + p.size, 0));

	$effect(() => {
		void query;
		void source;
		void sort;
		limit = PAGE;
	});

	function sentinel(node: HTMLElement) {
		const io = new IntersectionObserver(
			(e) => {
				if (e[0].isIntersecting && limit < results.length) limit += PAGE;
			},
			{ rootMargin: '600px' }
		);
		io.observe(node);
		return { destroy: () => io.disconnect() };
	}

	function open(p: PhotoRecord) {
		viewerIndex = results.indexOf(p);
	}

	function askDelete(list: PhotoRecord[]) {
		pendingDelete = list;
		confirmOpen = true;
	}

	async function doDelete() {
		const ids = pendingDelete.map((p) => p.id);
		await photos.remove(ids);
		selected = new Set();
		if (viewerIndex !== null)
			viewerIndex = results.length ? Math.min(viewerIndex, results.length - 1) : null;
		toast.success(`Deleted ${ids.length} photo${ids.length === 1 ? '' : 's'} from this device.`);
	}
</script>

<PageHeader
	title="Library"
	description={photos.items.length
		? `${photos.items.length} photos · ${formatBytes(totalSize)} on this device`
		: 'Photos stored on this device.'}
>
	{#snippet actions()}
		{#if photos.items.length}
			<Button
				variant={selecting ? 'secondary' : 'outline'}
				class="h-10 rounded-full px-4"
				onclick={() => {
					selecting = !selecting;
					selected = new Set();
				}}
			>
				{selecting ? 'Done' : 'Select'}
			</Button>
		{/if}
		<Button href={resolve('/(app)/transfer')} class="h-10 rounded-full px-4">
			<ImagePlus /> Import
		</Button>
	{/snippet}
</PageHeader>

{#if photos.items.length}
	<div class="mb-5 flex flex-wrap items-center gap-2">
		<label class="relative min-w-48 flex-1">
			<span class="sr-only">Search photos</span>
			<Search
				class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
				aria-hidden="true"
			/>
			<Input
				bind:value={query}
				type="search"
				placeholder="Search by file name, camera or lens"
				class="pl-10"
			/>
		</label>
		<div
			class="flex rounded-full border border-input bg-card p-0.5"
			role="group"
			aria-label="Filter by source"
		>
			{#each [['all', 'All'], ['local', 'Local'], ['camera', 'Camera']] as [v, l] (v)}
				<button
					type="button"
					aria-pressed={source === v}
					onclick={() => (source = v as PhotoSource | 'all')}
					class={[
						'h-9 rounded-full px-3.5 text-sm transition-colors',
						source === v
							? 'bg-primary text-primary-foreground'
							: 'text-muted-foreground hover:text-foreground'
					]}
				>
					{l}
				</button>
			{/each}
		</div>
		<Select
			aria-label="Sort"
			value={sort}
			onChange={(v) => settings.update((s) => (s.gallery.sort = v))}
			options={[
				{ value: 'taken-desc', label: 'Newest first' },
				{ value: 'taken-asc', label: 'Oldest first' },
				{ value: 'imported-desc', label: 'Recently imported' },
				{ value: 'name-asc', label: 'File name' },
				{ value: 'size-desc', label: 'Largest first' }
			] satisfies { value: SortKey; label: string }[]}
		/>
		<Select
			aria-label="Group by"
			value={groupBy}
			disabled={!sort.startsWith('taken')}
			onChange={(v) => settings.update((s) => (s.gallery.groupBy = v))}
			options={[
				{ value: 'day', label: 'Group by day' },
				{ value: 'month', label: 'Group by month' },
				{ value: 'none', label: 'No grouping' }
			] satisfies { value: GroupBy; label: string }[]}
		/>
	</div>
{/if}

{#if !photos.loaded}
	<div class="grid grid-cols-3 gap-2 sm:grid-cols-4">
		{#each Array(15) as _, i (i)}<div
				class="aspect-square animate-pulse rounded-lg bg-muted"
			></div>{/each}
	</div>
{:else if photos.loadError}
	<EmptyState icon={SearchX} title="The library could not be opened" description={photos.loadError}>
		<Button class="h-10 rounded-full px-4" onclick={() => photos.load(true)}>Try again</Button>
	</EmptyState>
{:else if photos.items.length === 0}
	<EmptyState
		icon={ImagePlus}
		title="Your library is empty"
		description={connection.status === 'connected' && !connection.simulated
			? `${connection.info?.model ?? 'Your camera'} is connected over Bluetooth, which carries shutter commands only. To get photos, connect the camera with a USB cable and open Transfer → From camera (computer only), or copy them to this device and import them.`
			: 'Import photos from this device. They are stored privately in this browser and work offline.'}
	>
		<Button href={resolve('/(app)/transfer')} class="h-11 rounded-full px-6">Import photos</Button>
	</EmptyState>
{:else if results.length === 0}
	<EmptyState icon={SearchX} title="No matches" description="Try a different search or filter.">
		<Button
			variant="outline"
			class="h-10 rounded-full px-4"
			onclick={() => {
				query = '';
				source = 'all';
			}}
		>
			Clear filters
		</Button>
	</EmptyState>
{:else}
	<div class="space-y-6">
		{#each groups as g (g.key)}
			<section>
				{#if g.label}
					<h2
						class="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-1 mb-2 bg-background/85 px-1 py-1.5 text-sm font-medium backdrop-blur"
					>
						{g.label} <span class="text-muted-foreground">· {g.photos.length}</span>
					</h2>
				{/if}
				<PhotoGrid
					photos={g.photos}
					{selecting}
					bind:selected
					density={settings.current.gallery.density}
					onOpen={open}
				/>
			</section>
		{/each}
		{#if limit < results.length}
			<div use:sentinel class="py-6 text-center text-sm text-muted-foreground">Loading more…</div>
		{/if}
	</div>
{/if}

{#if selecting && selected.size}
	<div
		class="fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-1 rounded-full border border-border bg-popover/95 p-1.5 pl-4 shadow-card backdrop-blur"
	>
		<span class="flex-1 text-sm font-medium">{selected.size} selected</span>
		{#if shareSupported()}
			<Button
				variant="ghost"
				size="icon-lg"
				class="rounded-full"
				aria-label="Share or save selected"
				onclick={() => sharePhotos(selectedPhotos)}
			>
				<Share />
			</Button>
		{/if}
		<Button
			variant="ghost"
			size="icon-lg"
			class="rounded-full"
			aria-label="Download selected"
			onclick={() => downloadPhotos(selectedPhotos)}
		>
			<Download />
		</Button>
		<Button
			variant="ghost"
			size="icon-lg"
			class="rounded-full text-destructive"
			aria-label="Delete selected"
			onclick={() => askDelete(selectedPhotos)}
		>
			<Trash />
		</Button>
	</div>
{/if}

<PhotoViewer photos={results} bind:index={viewerIndex} onDelete={(p) => askDelete([p])} />

<ConfirmDialog
	bind:open={confirmOpen}
	title={pendingDelete.length === 1
		? 'Delete this photo?'
		: `Delete ${pendingDelete.length} photos?`}
	description="They are removed from this device’s FujiConnect library. Originals elsewhere (camera, Photos app) are not affected."
	onConfirm={doDelete}
/>
