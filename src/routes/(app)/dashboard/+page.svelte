<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import Wifi from '@lucide/svelte/icons/wifi';
	import ArrowDownToLine from '@lucide/svelte/icons/arrow-down-to-line';
	import Images from '@lucide/svelte/icons/images';
	import Aperture from '@lucide/svelte/icons/aperture';
	import Activity from '@lucide/svelte/icons/activity';
	import Camera from '@lucide/svelte/icons/camera';
	import BatteryMedium from '@lucide/svelte/icons/battery-medium';
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import ScrollText from '@lucide/svelte/icons/scroll-text';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import Panel from '#lib/components/layout/Panel.svelte';
	import EmptyState from '#lib/components/layout/EmptyState.svelte';
	import StatusBadge from '#lib/components/connection/StatusBadge.svelte';
	import SimulationBanner from '#lib/components/connection/SimulationBanner.svelte';
	import PhotoThumb from '#lib/components/gallery/PhotoThumb.svelte';
	import { connection } from '#lib/stores/connection.svelte.js';
	import { photos } from '#lib/stores/photos.svelte.js';
	import { logger } from '#lib/stores/logs.svelte.js';
	import { METHOD_LABEL } from '#lib/types/camera.js';
	import { formatDateTime, sortPhotos, timeAgo } from '#lib/utils/photos.js';

	onMount(() => void photos.load());

	/** One tap: connects the camera on the USB cable; on failure, points to the other methods. */
	async function quickConnect() {
		if (await connection.connect('usb')) {
			toast.success(`Connected to ${connection.info?.model}.`);
			return;
		}
		if (connection.status === 'error')
			toast.error(connection.lastError ?? 'Could not connect.', {
				action: { label: 'Other ways', onClick: () => void goto(resolve('/(app)/connect')) }
			});
	}

	const recent = $derived(sortPhotos(photos.items, 'imported-desc').slice(0, 6));
	const activity = $derived(logger.entries.slice(0, 6));
	const battery = $derived(
		connection.camera?.getCapabilities().battery ? connection.camera.getStatus().battery : undefined
	);

	// Health = state plus recent attempt outcomes, so a flaky link shows even while connected.
	const health = $derived.by(() => {
		const recentAttempts = connection.attempts.slice(0, 10);
		const failures = recentAttempts.filter(
			(a) => a.outcome !== 'success' && a.outcome !== 'cancelled'
		).length;
		if (connection.status === 'error')
			return { label: 'Failing', tone: 'text-destructive', bar: 'bg-destructive', value: 15 };
		if (connection.status === 'reconnecting')
			return { label: 'Unstable', tone: 'text-warning', bar: 'bg-warning', value: 45 };
		if (connection.status === 'connected')
			return failures > 2
				? { label: 'Unstable', tone: 'text-warning', bar: 'bg-warning', value: 60 }
				: { label: 'Healthy', tone: 'text-success', bar: 'bg-success', value: 100 };
		return {
			label: 'Idle',
			tone: 'text-muted-foreground',
			bar: 'bg-muted-foreground/40',
			value: 0
		};
	});

	const actions = [
		{ href: resolve('/(app)/connect'), label: 'Connect camera', icon: Wifi },
		{ href: resolve('/(app)/transfer'), label: 'Import photos', icon: ArrowDownToLine },
		{ href: resolve('/(app)/library'), label: 'Open library', icon: Images },
		{ href: resolve('/(app)/remote'), label: 'Remote', icon: Aperture },
		{ href: resolve('/(app)/diagnostics'), label: 'Diagnostics', icon: Activity }
	];
	const levelDot = { info: 'bg-primary', warn: 'bg-warning', error: 'bg-destructive' };
</script>

<PageHeader title="Home" description="Your camera connection, recent photos and activity." />

<div class="stagger grid gap-4">
	<Panel title="Camera" class="">
		{#snippet actions()}
			<StatusBadge status={connection.status} simulated={connection.simulated} />
		{/snippet}

		{#if connection.simulated && connection.status === 'connected'}
			<div class="mb-4"><SimulationBanner /></div>
		{/if}

		<div class="flex items-center gap-4">
			<span class="grid size-14 shrink-0 place-items-center rounded-2xl bg-elevated">
				<Camera class="size-6 text-muted-foreground" aria-hidden="true" />
			</span>
			<div class="min-w-0">
				<p class="truncate text-lg font-semibold">
					{connection.info?.model ?? 'No camera connected'}
				</p>
				<p class="text-sm text-muted-foreground">
					{connection.method ? METHOD_LABEL[connection.method] : 'Not connected yet'}
				</p>
			</div>
		</div>

		<dl class="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm sm:grid-cols-3">
			<div>
				<dt class="text-xs text-muted-foreground">Last connection</dt>
				<dd
					class="mt-0.5 font-medium"
					title={connection.lastConnection
						? formatDateTime(connection.lastConnection.at)
						: undefined}
				>
					{#if connection.lastConnection}
						{timeAgo(connection.lastConnection.at)}
						{#if connection.lastConnection.simulated}<span class="text-xs text-primary">
								(simulation)
							</span>{/if}
					{:else}Never{/if}
				</dd>
			</div>
			<div>
				<dt class="text-xs text-muted-foreground">Connection health</dt>
				<dd class="mt-1">
					<span class="text-sm font-medium {health.tone}">{health.label}</span>
					<span class="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted">
						<span
							class="block h-full rounded-full transition-all duration-500 {health.bar}"
							style="width: {health.value}%"
						></span>
					</span>
				</dd>
			</div>
			{#if battery !== undefined}
				<div>
					<dt class="text-xs text-muted-foreground">Battery</dt>
					<dd class="mt-0.5 flex items-center gap-1.5 font-medium">
						<BatteryMedium class="size-4" aria-hidden="true" />{battery}%
					</dd>
				</div>
			{/if}
		</dl>

		{#if connection.lastError && connection.status === 'error'}
			<p class="mt-4 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
				{connection.lastError}
			</p>
		{/if}

		<div class="mt-5 flex flex-wrap gap-2">
			{#if connection.status === 'connected'}
				<Button
					variant="outline"
					class="h-10 rounded-full px-4"
					onclick={() => connection.disconnect()}
				>
					Disconnect
				</Button>
				{#if connection.method === 'usb'}
					<Button href={resolve('/(app)/transfer')} class="h-10 rounded-full px-4">
						Camera photos
					</Button>
				{:else}
					<Button href={resolve('/(app)/remote')} class="h-10 rounded-full px-4">
						Open Remote
					</Button>
				{/if}
			{:else if connection.busy}
				<Button
					variant="outline"
					class="h-10 rounded-full px-4"
					onclick={() => connection.cancel()}
				>
					Cancel
				</Button>
			{:else}
				<Button class="h-10 rounded-full px-4" onclick={quickConnect}>Connect camera</Button>
				<Button href={resolve('/(app)/connect')} variant="outline" class="h-10 rounded-full px-4">
					Other ways
				</Button>
				{#if connection.method}
					<Button
						variant="outline"
						class="h-10 rounded-full px-4"
						onclick={() => connection.reconnect()}
					>
						Reconnect
					</Button>
				{/if}
			{/if}
		</div>
	</Panel>

	<Panel title="Quick actions">
		<ul class="grid grid-cols-2 gap-2">
			{#each actions as a (a.label)}
				<li>
					<a
						href={a.href}
						class="flex h-12 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-muted"
					>
						<a.icon class="size-4.5 text-primary" aria-hidden="true" />
						{a.label}
					</a>
				</li>
			{/each}
		</ul>
	</Panel>

	<Panel title="Recent photos" description="Most recently imported to this device." class="">
		{#snippet actions()}
			{#if recent.length}<a
					href={resolve('/(app)/library')}
					class="text-sm text-primary hover:underline"
				>
					View all
				</a>{/if}
		{/snippet}
		{#if !photos.loaded}
			<div class="grid grid-cols-3 gap-2 sm:grid-cols-6">
				{#each Array(6) as _, i (i)}<div
						class="aspect-square animate-pulse rounded-lg bg-muted"
					></div>{/each}
			</div>
		{:else if photos.loadError}
			<p class="text-sm text-destructive">{photos.loadError}</p>
		{:else if recent.length === 0}
			<EmptyState
				icon={ImagePlus}
				title="No photos yet"
				description="Import photos from this device to start your library."
			>
				<Button href={resolve('/(app)/transfer')} class="h-10 rounded-full px-4">
					Import photos
				</Button>
			</EmptyState>
		{:else}
			<ul class="grid grid-cols-3 gap-2 sm:grid-cols-6">
				{#each recent as p (p.id)}
					<li class="aspect-square overflow-hidden rounded-lg">
						<a href={resolve('/(app)/library')} aria-label="Open {p.name} in the library">
							<PhotoThumb photo={p} />
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</Panel>

	<Panel title="Recent activity">
		{#snippet actions()}
			{#if activity.length}<a
					href={resolve('/(app)/diagnostics')}
					class="text-sm text-primary hover:underline"
				>
					All logs
				</a>{/if}
		{/snippet}
		{#if activity.length === 0}
			<EmptyState icon={ScrollText} title="No activity yet" />
		{:else}
			<ol class="space-y-3">
				{#each activity as e (e.id)}
					<li class="flex gap-3 text-sm">
						<span
							class="mt-1.5 size-1.5 shrink-0 rounded-full {levelDot[e.level]}"
							aria-hidden="true"
						></span>
						<div class="min-w-0">
							<p class="line-clamp-2">{e.message}</p>
							<p class="text-xs text-muted-foreground">{e.source} · {timeAgo(e.at)}</p>
						</div>
					</li>
				{/each}
			</ol>
		{/if}
	</Panel>
</div>
