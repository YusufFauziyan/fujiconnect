<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import History from '@lucide/svelte/icons/history';
	import Download from '@lucide/svelte/icons/download';
	import Share from '@lucide/svelte/icons/share';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Progress } from '#lib/components/ui/progress/index.js';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import Panel from '#lib/components/layout/Panel.svelte';
	import EmptyState from '#lib/components/layout/EmptyState.svelte';
	import ConfirmDialog from '#lib/components/layout/ConfirmDialog.svelte';
	import SimulationBanner from '#lib/components/connection/SimulationBanner.svelte';
	import DropZone from '#lib/components/gallery/DropZone.svelte';
	import UsbCameraPanel from '#lib/components/transfer/UsbCameraPanel.svelte';
	import PhotoGrid from '#lib/components/gallery/PhotoGrid.svelte';
	import PhotoViewer from '#lib/components/gallery/PhotoViewer.svelte';
	import { photos, type ImportResult } from '#lib/stores/photos.svelte.js';
	import { connection } from '#lib/stores/connection.svelte.js';
	import type { PhotoRecord } from '#lib/services/storage/photo-db.js';
	import type { CameraPhoto } from '#lib/types/camera.js';
	import { formatBytes, formatDateTime, timeAgo } from '#lib/utils/photos.js';
	import { downloadPhotos, sharePhotos, shareSupported } from '#lib/utils/photo-actions.js';

	onMount(() => void photos.load());

	let tab = $state(
		connection.status === 'connected' && connection.method === 'usb' ? 'camera' : 'local'
	);
	let session = $state<PhotoRecord[]>([]);
	let lastResult = $state<ImportResult | null>(null);
	let selected = $state(new Set<string>());
	let viewerIndex = $state<number | null>(null);
	let confirmHistory = $state(false);

	const selectedPhotos = $derived(session.filter((p) => selected.has(p.id)));

	async function onFiles(files: File[]) {
		try {
			const r = await photos.importFiles(files, 'local');
			lastResult = r;
			session = [...r.imported, ...session];
			if (r.imported.length)
				toast.success(`Imported ${r.imported.length} photo${r.imported.length === 1 ? '' : 's'}.`);
			if (r.skipped.length) toast.info(`${r.skipped.length} already in your library, skipped.`);
			if (r.failed.length)
				toast.error(
					`${r.failed.length} file${r.failed.length === 1 ? '' : 's'} could not be imported.`
				);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Import failed.');
		}
	}

	// Camera side: only ever lists what the connected adapter reports.
	let cameraPhotos = $state<CameraPhoto[] | null>(null);
	let cameraError = $state<string | null>(null);
	$effect(() => {
		const cam = connection.camera;
		if (tab !== 'camera' || !cam || !connection.simulated) return;
		cameraPhotos = null;
		cameraError = null;
		cam.listPhotos().then(
			(list) => (cameraPhotos = list),
			(e: unknown) => (cameraError = e instanceof Error ? e.message : String(e))
		);
	});
</script>

<PageHeader title="Transfer" description="Bring photos into your private library on this device." />

<Tabs.Root bind:value={tab}>
	<Tabs.List class="mb-5">
		<Tabs.Trigger value="local">From this device</Tabs.Trigger>
		<Tabs.Trigger value="camera">From camera</Tabs.Trigger>
	</Tabs.List>
	<Tabs.Content value="local" class="space-y-4">
		<DropZone {onFiles} disabled={!!photos.progress} />

		{#if photos.progress}
			<Panel>
				<div class="flex items-center gap-3 text-sm">
					<Loader class="size-4 animate-spin text-primary" aria-hidden="true" />
					<span class="min-w-0 flex-1 truncate">Importing {photos.progress.current}</span>
					<span class="text-muted-foreground tabular-nums">
						{photos.progress.done}/{photos.progress.total}
					</span>
				</div>
				<Progress value={photos.progress.done} max={photos.progress.total} class="mt-3" />
			</Panel>
		{/if}

		{#if lastResult?.failed.length}
			<Panel title="Not imported">
				<ul class="space-y-1.5 text-sm">
					{#each lastResult.failed as f (f.name)}
						<li>
							<span class="font-medium">{f.name}</span> —
							<span class="text-destructive">{f.reason}</span>
						</li>
					{/each}
				</ul>
			</Panel>
		{/if}

		{#if session.length}
			<Panel title="Imported this session" description="Local imports, stored on this device.">
				{#snippet actions()}
					{#if selected.size}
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
							variant="outline"
							class="h-9 rounded-full px-3"
							onclick={() => downloadPhotos(selectedPhotos)}
						>
							<Download /> Download {selected.size}
						</Button>
					{:else}
						<Button
							variant="ghost"
							class="h-9 rounded-full px-3"
							onclick={() => (selected = new Set(session.map((p) => p.id)))}
						>
							Select all
						</Button>
					{/if}
				{/snippet}
				<PhotoGrid photos={session} selecting bind:selected density="compact" />
				<div class="mt-4 flex gap-2">
					{#if selected.size}<Button
							variant="ghost"
							class="h-9 rounded-full px-3"
							onclick={() => (selected = new Set())}
						>
							Clear selection
						</Button>{/if}
					<Button href={resolve('/(app)/library')} variant="ghost" class="h-9 rounded-full px-3">
						Open library
					</Button>
					<Button variant="ghost" class="h-9 rounded-full px-3" onclick={() => (viewerIndex = 0)}>
						View
					</Button>
				</div>
			</Panel>
		{/if}

		<Panel title="Transfer history">
			{#snippet actions()}
				{#if photos.history.length}<Button
						variant="ghost"
						size="sm"
						onclick={() => (confirmHistory = true)}
					>
						Clear
					</Button>{/if}
			{/snippet}
			{#if photos.history.length === 0}
				<EmptyState icon={History} title="No transfers yet" />
			{:else}
				<ol class="divide-y divide-border text-sm">
					{#each photos.history as h (h.id)}
						<li class="flex items-center gap-3 py-2.5">
							<span
								class="rounded-full px-2 py-0.5 text-xs {h.source === 'camera'
									? 'bg-primary-soft text-primary'
									: 'bg-muted text-muted-foreground'}"
							>
								{h.source === 'camera' ? 'Camera' : 'Local'}
							</span>
							<span class="min-w-0 flex-1">
								{h.imported} imported{h.skipped ? `, ${h.skipped} skipped` : ''}{h.failed
									? `, ${h.failed} failed`
									: ''}
								<span class="text-muted-foreground">· {formatBytes(h.bytes)}</span>
							</span>
							<time
								class="text-xs text-muted-foreground"
								datetime={h.at}
								title={formatDateTime(h.at)}
							>
								{timeAgo(h.at)}
							</time>
						</li>
					{/each}
				</ol>
			{/if}
		</Panel>
	</Tabs.Content>

	<Tabs.Content value="camera" class="space-y-4">
		<UsbCameraPanel onImported={(records) => (session = [...records, ...session])} />
		<!-- Over Bluetooth the camera cannot list photos, so only the simulation list is shown here. -->
		{#if connection.camera && connection.simulated}
			<SimulationBanner />
			<Panel
				title="Photos on {connection.info?.model}"
				description="Camera photos are always labeled separately from local imports."
			>
				{#if cameraError}
					<p class="text-sm text-destructive">{cameraError}</p>
				{:else if cameraPhotos === null}
					<p class="flex items-center gap-2 text-sm text-muted-foreground">
						<Loader class="size-4 animate-spin" /> Reading the camera’s photo list…
					</p>
				{:else if cameraPhotos.length === 0}
					<p class="text-sm text-muted-foreground">
						{connection.simulated
							? 'The simulated camera has no photos. Simulation never creates or transfers images.'
							: 'The camera reports no photos.'}
					</p>
				{:else}
					<ul class="divide-y divide-border text-sm">
						{#each cameraPhotos as cp (cp.id)}<li class="py-2">
								{cp.name} · {formatBytes(cp.size)}
							</li>{/each}
					</ul>
				{/if}
			</Panel>
		{/if}
	</Tabs.Content>
</Tabs.Root>

<PhotoViewer photos={session} bind:index={viewerIndex} />

<ConfirmDialog
	bind:open={confirmHistory}
	title="Clear transfer history?"
	description="Only the history list is removed. Your photos stay in the library."
	confirmLabel="Clear history"
	onConfirm={() => photos.clearHistory()}
/>
