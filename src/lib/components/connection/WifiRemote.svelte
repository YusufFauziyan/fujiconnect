<script lang="ts">
	import { onDestroy } from 'svelte';
	import { toast } from 'svelte-sonner';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import { Button } from '#lib/components/ui/button/index.js';
	import FeatureLabel from '#lib/components/layout/FeatureLabel.svelte';
	import Select from '#lib/components/form/Select.svelte';
	import { logger } from '#lib/stores/logs.svelte.js';
	import { ISO_VALUES } from '#lib/services/camera/exposure.js';
	import {
		wifiCapture,
		wifiExposure,
		wifiLiveViewUrl,
		wifiRemote,
		wifiSetIso,
		wifiStep,
		type ExposureStep,
		type RemoteExposure
	} from '#lib/services/camera/usb-bridge.js';

	// Remote shooting over the camera's Wi-Fi, through the local bridge. Real camera only.
	let on = $state(false);
	let switching = $state(false);
	let capturing = $state(false);
	let busy = $state(false);
	let exp = $state<RemoteExposure>({});
	let stream = $state(0); // bumps the live-view URL to reconnect the stream
	let poll: ReturnType<typeof setInterval> | undefined;

	const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

	async function refresh() {
		try {
			exp = await wifiExposure();
			on = exp.remote === true;
		} catch {
			/* session gone; the next action reports it */
		}
	}

	async function toggle() {
		switching = true;
		try {
			on = (await wifiRemote(!on)).remote;
			logger.info('remote', on ? 'Wi-Fi remote mode on.' : 'Wi-Fi remote mode off.');
			if (on) {
				stream++;
				await refresh();
				poll = setInterval(() => void refresh(), 2000);
			} else clearInterval(poll);
		} catch (e) {
			toast.error(`Remote mode: ${message(e)}`);
			logger.error('remote', `Wi-Fi remote mode: ${message(e)}`);
		} finally {
			switching = false;
		}
	}

	async function shoot() {
		capturing = true;
		navigator.vibrate?.(20);
		try {
			await wifiCapture();
			toast.success('Photo taken. It is saved on the camera’s card.');
			logger.info('remote', 'Shutter released over Wi-Fi.');
		} catch (e) {
			toast.error(`Capture failed: ${message(e)}`);
		} finally {
			capturing = false;
		}
	}

	async function change(run: () => Promise<RemoteExposure>, what: string) {
		busy = true;
		try {
			exp = { ...exp, ...(await run()) };
		} catch (e) {
			// The camera refuses when a dial on the body sets this value (e.g. not on "A").
			toast.error(`${what}: ${message(e)}. Check the dial on the camera.`);
		} finally {
			busy = false;
		}
	}

	const step = (what: ExposureStep, up: boolean, label: string) =>
		change(() => wifiStep(what, up), label);

	const isoOptions = ISO_VALUES.filter((v): v is number => typeof v === 'number').map((v) => ({
		value: String(v),
		label: `ISO ${v}`
	}));

	const ev = $derived(
		exp.exposureCompensation === undefined
			? '–'
			: `${exp.exposureCompensation > 0 ? '+' : exp.exposureCompensation < 0 ? '−' : '±'}${Math.abs(exp.exposureCompensation)}`
	);

	// Pick up a remote session left on by an earlier visit.
	void refresh().then(() => {
		if (on) poll = setInterval(() => void refresh(), 2000);
	});

	onDestroy(() => clearInterval(poll));

	const stepBtn =
		'grid size-11 place-items-center rounded-full border border-border transition-colors hover:bg-muted disabled:opacity-40';
</script>

<section class="mt-8 border-t border-border pt-5">
	<div class="flex items-center justify-between gap-2">
		<h3 class="text-sm font-semibold">Wi-Fi remote</h3>
		<FeatureLabel kind="Experimental" />
	</div>
	<p class="mt-1 text-sm text-muted-foreground">
		Live view, shutter and exposure over the camera’s Wi-Fi. Photo browsing pauses while it is on.
	</p>

	<Button
		class="mt-3 h-11 rounded-full px-5"
		variant={on ? 'outline' : 'default'}
		disabled={switching}
		onclick={toggle}
	>
		{#if switching}<Loader class="size-4 animate-spin" />{/if}
		{on ? 'Stop remote (back to photos)' : 'Start remote shooting'}
	</Button>

	{#if on}
		<div class="mt-4 overflow-hidden rounded-2xl border border-border bg-black">
			{#key stream}
				<img
					src={wifiLiveViewUrl(stream)}
					alt="Live view from the camera"
					class="aspect-[3/2] w-full object-contain"
					onerror={() => setTimeout(() => stream++, 1500)}
				/>
			{/key}
		</div>

		<dl class="mt-4 grid grid-cols-2 gap-3 text-sm">
			{#snippet stepper(label: string, value: string, what: ExposureStep)}
				<div class="rounded-xl bg-muted/60 p-3">
					<dt class="text-xs text-muted-foreground">{label}</dt>
					<dd class="mt-1 flex items-center justify-between gap-2">
						<button
							type="button"
							class={stepBtn}
							aria-label="{label} down"
							disabled={busy}
							onclick={() => step(what, false, label)}
						>
							<Minus class="size-4" />
						</button>
						<span class="font-mono text-base tabular-nums">{value}</span>
						<button
							type="button"
							class={stepBtn}
							aria-label="{label} up"
							disabled={busy}
							onclick={() => step(what, true, label)}
						>
							<Plus class="size-4" />
						</button>
					</dd>
				</div>
			{/snippet}
			{@render stepper('Shutter', exp.shutterSpeed ? `${exp.shutterSpeed}s` : '–', 'shutterSpeed')}
			{@render stepper('Aperture', exp.aperture ? `f/${exp.aperture}` : '–', 'aperture')}
			{@render stepper('Exposure', `${ev} EV`, 'exposureCompensation')}
			<div class="rounded-xl bg-muted/60 p-3">
				<dt class="text-xs text-muted-foreground">
					ISO {exp.iso ? `${exp.iso.value}${exp.iso.auto ? ' (auto)' : ''}` : '–'}
				</dt>
				<dd class="mt-1">
					<Select
						value={exp.iso && !exp.iso.auto ? String(exp.iso.value) : ''}
						options={isoOptions}
						disabled={busy}
						aria-label="ISO"
						class="w-full"
						onChange={(v) => change(() => wifiSetIso(Number(v)), 'ISO')}
					/>
				</dd>
			</div>
		</dl>

		<div class="mt-6 flex justify-center">
			<button
				type="button"
				onclick={shoot}
				disabled={capturing}
				aria-label="Take photo over Wi-Fi"
				class="group grid size-24 place-items-center rounded-full border-4 border-foreground/80 transition-transform active:scale-95 disabled:opacity-60"
			>
				<span class="size-16 rounded-full bg-destructive transition-transform group-active:scale-90"
				></span>
			</button>
		</div>
		<p class="mt-3 text-center text-xs text-muted-foreground">
			Values the camera’s dials control (for example the shutter dial when it is not on A) cannot be
			changed from here.
		</p>
	{/if}
</section>
