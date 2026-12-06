<script lang="ts">
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import Aperture from '@lucide/svelte/icons/aperture';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Grid3x3 from '@lucide/svelte/icons/grid-3x3';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import Panel from '#lib/components/layout/Panel.svelte';
	import EmptyState from '#lib/components/layout/EmptyState.svelte';
	import FeatureLabel from '#lib/components/layout/FeatureLabel.svelte';
	import StatusBadge from '#lib/components/connection/StatusBadge.svelte';
	import SimulationBanner from '#lib/components/connection/SimulationBanner.svelte';
	import LiveView from '#lib/components/camera/LiveView.svelte';
	import { connection } from '#lib/stores/connection.svelte.js';
	import { logger } from '#lib/stores/logs.svelte.js';
	import {
		APERTURES,
		EV_VALUES,
		ISO_VALUES,
		SHUTTER_SPEEDS,
		formatEv,
		stepValue
	} from '#lib/services/camera/exposure.js';
	import type { CameraSettings, FocusMode } from '#lib/types/camera.js';
	import { FujifilmBleCamera } from '#lib/services/camera/fujifilm-ble.js';
	import CameraWifi from '#lib/components/connection/CameraWifi.svelte';

	const camera = $derived(connection.status === 'connected' ? connection.camera : null);
	// Re-read when the camera changes; local edits overwrite it until then (writable derived).
	let cam = $derived<CameraSettings | null>(
		camera?.getCapabilities().settings ? camera.getSettings() : null
	);
	// Real Bluetooth remote: shutter and focus only.
	const ble = $derived(camera instanceof FujifilmBleCamera ? camera : null);
	let focusing = $state(false);

	async function focus(down: boolean) {
		if (!ble || focusing === down) return;
		focusing = down;
		try {
			await (down ? ble.focusPress() : ble.focusRelease());
		} catch (e) {
			focusing = false;
			toast.error(e instanceof Error ? e.message : 'Focus command failed.');
		}
	}
	let showGrid = $state(true);
	let flash = $state(0);
	let capturing = $state(false);

	async function update(patch: Partial<CameraSettings>) {
		if (!camera) return;
		try {
			cam = await camera.updateSettings(patch);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Could not change the setting.');
		}
	}

	async function shoot() {
		if (!camera || capturing) return;
		capturing = true;
		flash++;
		navigator.vibrate?.(20);
		try {
			const r = await camera.capturePhoto();
			if (r.simulated) {
				toast('Simulated capture — no photo was created.');
				logger.info('remote', 'Simulated shutter release (no file).');
			} else {
				toast.success('Shutter released on the camera.');
				logger.info('remote', 'Shutter released over Bluetooth.');
			}
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Capture failed.');
		} finally {
			capturing = false;
		}
	}

	type Dial = { label: string; value: string; dec: () => void; inc: () => void };
	const dials = $derived<Dial[]>(
		cam
			? [
					{
						label: 'ISO',
						value: String(cam.iso),
						dec: () => update({ iso: stepValue(ISO_VALUES, cam!.iso, -1) }),
						inc: () => update({ iso: stepValue(ISO_VALUES, cam!.iso, 1) })
					},
					{
						label: 'Shutter',
						value: cam.shutterSpeed,
						dec: () => update({ shutterSpeed: stepValue(SHUTTER_SPEEDS, cam!.shutterSpeed, 1) }),
						inc: () => update({ shutterSpeed: stepValue(SHUTTER_SPEEDS, cam!.shutterSpeed, -1) })
					},
					{
						label: 'Aperture',
						value: `f/${cam.aperture}`,
						dec: () => update({ aperture: stepValue(APERTURES, cam!.aperture, -1) }),
						inc: () => update({ aperture: stepValue(APERTURES, cam!.aperture, 1) })
					},
					{
						label: 'Exp. comp.',
						value: formatEv(cam.exposureCompensation),
						dec: () =>
							update({ exposureCompensation: stepValue(EV_VALUES, cam!.exposureCompensation, -1) }),
						inc: () =>
							update({ exposureCompensation: stepValue(EV_VALUES, cam!.exposureCompensation, 1) })
					}
				]
			: []
	);
	const focusModes: FocusMode[] = ['AF-S', 'AF-C', 'MF'];
	const captureModes: { v: CameraSettings['captureMode']; l: string }[] = [
		{ v: 'single', l: 'Single' },
		{ v: 'continuous', l: 'Burst' },
		{ v: 'timer', l: 'Timer' }
	];
	const seg = (on: boolean) => [
		'h-9 flex-1 rounded-full text-sm transition-colors',
		on ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
	];
</script>

<PageHeader title="Remote" description="Shutter, live view and exposure controls.">
	{#snippet actions()}<StatusBadge
			status={connection.status}
			simulated={connection.simulated}
		/>{/snippet}
</PageHeader>

{#if !camera}
	<EmptyState
		icon={Aperture}
		title="No camera connected"
		description="Connect a camera over Bluetooth (experimental, shutter and focus only; Chrome or Edge on a computer or Android), or explore the full remote in Simulation Mode. Live view and settings need Wi-Fi, which browsers cannot reach."
	>
		<div class="flex w-full flex-wrap justify-center gap-2">
			<FeatureLabel kind="Requires Camera Integration" />
			<FeatureLabel kind="Simulation Only" />
		</div>
		<div class="flex w-full flex-wrap justify-center gap-2">
			<Button
				class="h-11 rounded-full px-6"
				disabled={connection.busy}
				onclick={() => connection.connect('simulation')}
			>
				{#if connection.busy}<Loader class="animate-spin" />{/if} Start Simulation Mode
			</Button>
			<Button href={resolve('/(app)/connect')} variant="outline" class="h-11 rounded-full px-6">
				Connect
			</Button>
		</div>
	</EmptyState>
{:else if !cam && !camera.getCapabilities().capture}
	<Panel title="Connected over USB">
		{#snippet actions()}<FeatureLabel kind="Available" />{/snippet}
		<p class="text-sm text-muted-foreground">
			<strong class="text-foreground">{connection.info?.model}</strong> shares its card over USB, so you
			can browse and import photos. Live view, shutter and settings over USB are not supported yet.
		</p>
		<div class="mt-4 flex flex-wrap gap-2">
			<Button href={resolve('/(app)/transfer')} class="h-10 rounded-full px-4">
				Camera photos
			</Button>
			<Button href={resolve('/(app)/connect')} variant="outline" class="h-10 rounded-full px-4">
				Use the Bluetooth shutter
			</Button>
		</div>
		<div
			class="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground"
		>
			<span>Live view and exposure settings:</span>
			<FeatureLabel kind="Requires Camera Integration" />
		</div>
	</Panel>
{:else if !cam}
	<Panel title="Bluetooth remote">
		{#snippet actions()}<FeatureLabel kind="Experimental" />{/snippet}
		<p class="text-sm text-muted-foreground">
			Connected to <strong class="text-foreground">{connection.info?.model}</strong>. The photo is
			saved on the camera’s card.
		</p>
		<div class="mt-8 flex flex-col items-center gap-6">
			<button
				type="button"
				onclick={shoot}
				disabled={capturing}
				aria-label="Release shutter"
				class="group grid size-28 place-items-center rounded-full border-4 border-foreground/80 transition-transform active:scale-95 disabled:opacity-60"
			>
				<span class="size-20 rounded-full bg-destructive transition-transform group-active:scale-90"
				></span>
			</button>
			{#if ble}
				<button
					type="button"
					class={[
						'h-11 touch-none rounded-full border px-6 text-sm font-medium transition-colors select-none',
						focusing ? 'border-primary bg-primary-soft text-primary' : 'border-border'
					]}
					aria-pressed={focusing}
					onpointerdown={() => focus(true)}
					onpointerup={() => focus(false)}
					onpointerleave={() => focus(false)}
					onpointercancel={() => focus(false)}
				>
					{focusing ? 'Focusing… release to stop' : 'Hold to focus (half-press)'}
				</button>
			{/if}
		</div>
		{#if ble}<CameraWifi camera={ble} />{/if}
		<div
			class="mt-8 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground"
		>
			<span>Live view, exposure settings and photo transfer:</span>
			<FeatureLabel kind="Requires Camera Integration" />
		</div>
	</Panel>
{:else}
	{#if connection.simulated}<div class="mb-4"><SimulationBanner /></div>{/if}

	<div class="grid gap-4">
		<div>
			<LiveView
				source={camera.getLiveView()}
				settings={cam}
				{showGrid}
				{flash}
				onFocus={(p) => update({ focusPoint: p })}
			/>
			<div
				class="mt-3 flex items-center gap-3 rounded-2xl bg-card px-4 py-2.5 font-mono text-sm shadow-card"
			>
				<span class="rounded bg-primary-soft px-1.5 text-xs font-semibold text-primary uppercase">
					{cam.captureMode}
				</span>
				<span>{cam.shutterSpeed}</span>
				<span>f/{cam.aperture}</span>
				<span>ISO {cam.iso}</span>
				<span>{formatEv(cam.exposureCompensation)}</span>
				<span class="ml-auto text-muted-foreground">{cam.focusMode}</span>
				<button
					type="button"
					class="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"
					aria-label="Toggle grid"
					aria-pressed={showGrid}
					onclick={() => (showGrid = !showGrid)}
				>
					<Grid3x3 class="size-4" />
				</button>
			</div>
		</div>

		<Panel class="flex flex-col">
			<div class="grid grid-cols-2 gap-2">
				{#each dials as d (d.label)}
					<div class="rounded-xl bg-muted/60 p-2.5">
						<p class="text-center text-[0.68rem] tracking-wide text-muted-foreground uppercase">
							{d.label}
						</p>
						<div class="mt-1 flex items-center justify-between">
							<button
								type="button"
								class="grid size-9 place-items-center rounded-full hover:bg-background"
								aria-label="Decrease {d.label}"
								onclick={d.dec}
							>
								<Minus class="size-4" />
							</button>
							<span class="font-mono text-base font-semibold tabular-nums">{d.value}</span>
							<button
								type="button"
								class="grid size-9 place-items-center rounded-full hover:bg-background"
								aria-label="Increase {d.label}"
								onclick={d.inc}
							>
								<Plus class="size-4" />
							</button>
						</div>
					</div>
				{/each}
			</div>

			<p class="mt-5 mb-1.5 text-xs font-medium text-muted-foreground">Focus</p>
			<div class="flex rounded-full bg-muted/60 p-0.5" role="group" aria-label="Focus mode">
				{#each focusModes as f (f)}
					<button
						type="button"
						class={seg(cam.focusMode === f)}
						aria-pressed={cam.focusMode === f}
						onclick={() => update({ focusMode: f })}
					>
						{f}
					</button>
				{/each}
			</div>
			<p class="mt-1.5 text-xs text-muted-foreground">
				{cam.focusMode === 'MF'
					? 'Manual focus: tap-to-focus is off.'
					: 'Tap the live view to move the focus point.'}
			</p>

			<p class="mt-4 mb-1.5 text-xs font-medium text-muted-foreground">Capture mode</p>
			<div class="flex rounded-full bg-muted/60 p-0.5" role="group" aria-label="Capture mode">
				{#each captureModes as m (m.v)}
					<button
						type="button"
						class={seg(cam.captureMode === m.v)}
						aria-pressed={cam.captureMode === m.v}
						onclick={() => update({ captureMode: m.v })}
					>
						{m.l}
					</button>
				{/each}
			</div>

			<div class="mt-6 flex justify-center">
				<button
					type="button"
					onclick={shoot}
					disabled={capturing}
					aria-label="Release shutter{connection.simulated ? ' (simulated)' : ''}"
					class="group grid size-20 place-items-center rounded-full border-4 border-foreground/80 transition-transform active:scale-95 disabled:opacity-60"
				>
					<span
						class="size-14 rounded-full bg-destructive transition-transform group-active:scale-90"
					></span>
				</button>
			</div>
		</Panel>
	</div>
{/if}
