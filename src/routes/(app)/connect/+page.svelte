<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import Wifi from '@lucide/svelte/icons/wifi';
	import Router from '@lucide/svelte/icons/router';
	import Usb from '@lucide/svelte/icons/usb';
	import Bluetooth from '@lucide/svelte/icons/bluetooth';
	import FlaskConical from '@lucide/svelte/icons/flask-conical';
	import Check from '@lucide/svelte/icons/check';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Info from '@lucide/svelte/icons/info';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import Panel from '#lib/components/layout/Panel.svelte';
	import FeatureLabel, { type FeatureKind } from '#lib/components/layout/FeatureLabel.svelte';
	import StatusBadge from '#lib/components/connection/StatusBadge.svelte';
	import SimulationBanner from '#lib/components/connection/SimulationBanner.svelte';
	import { connection } from '#lib/stores/connection.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { logger } from '#lib/stores/logs.svelte.js';
	import { cameraHostSchema } from '#lib/services/connection/host.js';
	import {
		getBluetooth,
		type BluetoothConnectionAdapter,
		type SimulationConnectionAdapter
	} from '#lib/services/connection/adapters.js';
	import { collectEnvironment, type Environment } from '#lib/services/diagnostics/environment.js';
	import {
		METHOD_LABEL,
		type ConnectionMethod,
		type DiscoveredDevice,
		type SupportResult
	} from '#lib/types/camera.js';

	const methods: { id: ConnectionMethod; icon: typeof Wifi; summary: string }[] = [
		{
			id: 'usb',
			icon: Usb,
			summary: 'Cable to this computer. Browse and import photos straight from the card.'
		},
		{ id: 'wifi-direct', icon: Wifi, summary: 'Your phone joins the network the camera creates.' },
		{
			id: 'wifi-network',
			icon: Router,
			summary: 'Camera and phone share your home or studio Wi-Fi.'
		},
		{
			id: 'bluetooth',
			icon: Bluetooth,
			summary: 'Shutter remote over Bluetooth. Chrome or Edge on a computer or Android.'
		},
		{
			id: 'simulation',
			icon: FlaskConical,
			summary: 'Explore every screen with a simulated camera. No hardware.'
		}
	];

	let step = $state<1 | 2 | 3>(1);
	let method = $state<ConnectionMethod | null>(null);
	let support = $state<Partial<Record<ConnectionMethod, SupportResult>>>({});
	let env = $state<Environment | null>(null);
	let host = $state(settings.current.connection.cameraHost);
	let hostError = $state<string | null>(null);
	let simulateFailure = $state(false);
	let devices = $state<DiscoveredDevice[]>([]);
	let scanning = $state(false);

	onMount(async () => {
		env = await collectEnvironment();
		for (const m of methods) support[m.id] = await connection.adapters[m.id].isSupported();
	});

	function labelFor(id: ConnectionMethod): FeatureKind {
		if (id === 'simulation') return 'Simulation Only';
		if (id === 'bluetooth') return getBluetooth() ? 'Experimental' : 'Browser Not Supported';
		if (id === 'usb') return support.usb?.supported ? 'Available' : 'Requires Camera Integration';
		return 'Requires Camera Integration';
	}

	function choose(id: ConnectionMethod) {
		method = id;
		step = 2;
	}

	const bt = connection.adapters.bluetooth as BluetoothConnectionAdapter;

	async function scanBluetooth(allDevices = false) {
		scanning = true;
		try {
			devices = await bt.discover({ allDevices });
			logger.info('bluetooth', `Discovered: ${devices.map((d) => d.name).join(', ')}`);
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			// The user closing the browser chooser is not an error worth shouting about.
			if (!/cancel/i.test(msg)) toast.error(msg);
			logger.warn('bluetooth', `Discovery ended: ${msg}`);
		} finally {
			scanning = false;
		}
	}

	/** One tap: USB is the only method that needs no device chooser or settings. */
	async function quickConnect() {
		method = 'usb';
		step = 3;
		if (await connection.connect('usb')) toast.success(`Connected to ${connection.info?.model}`);
	}

	async function start() {
		if (!method) return;
		if (method === 'wifi-direct' || method === 'wifi-network') {
			const parsed = cameraHostSchema.safeParse(host);
			if (!parsed.success) {
				hostError = parsed.error.issues[0].message;
				return;
			}
			hostError = null;
			settings.update((s) => (s.connection.cameraHost = parsed.data));
		}
		step = 3;
		const ok = await connection.connect(method, { host, simulateFailure });
		if (ok) toast.success(`Connected to ${connection.info?.model}`);
	}

	const sim = connection.adapters.simulation as SimulationConnectionAdapter;
</script>

<PageHeader
	title="Connect"
	description="Pair with a Fujifilm camera, or explore with a simulated one."
/>

<ol class="mb-6 flex items-center gap-2 text-xs" aria-label="Setup steps">
	{#each ['Method', 'Setup', 'Connect'] as label, i (label)}
		{@const n = i + 1}
		<li class="flex items-center gap-2">
			<span
				class={[
					'grid size-6 place-items-center rounded-full font-semibold transition-colors',
					step > n
						? 'bg-success text-white'
						: step === n
							? 'bg-primary text-primary-foreground'
							: 'bg-muted text-muted-foreground'
				]}
				aria-current={step === n ? 'step' : undefined}
			>
				{#if step > n}<Check class="size-3.5" />{:else}{n}{/if}
			</span>
			<span class={step === n ? 'font-medium' : 'text-muted-foreground'}>{label}</span>
			{#if n < 3}<span class="h-px w-6 bg-border sm:w-12" aria-hidden="true"></span>{/if}
		</li>
	{/each}
</ol>

<div class="grid gap-4">
	<div>
		{#if step === 1}
			<div class="mb-4 rounded-2xl border border-primary/30 bg-primary-soft p-4">
				<p class="font-medium">One-tap connect</p>
				<p class="mt-1 text-sm text-muted-foreground">
					Plug the camera into this computer with a USB cable, turn it on, and tap Connect. Its
					photos are ready to browse right away.
				</p>
				<Button
					class="mt-3 h-11 rounded-full px-6"
					onclick={quickConnect}
					disabled={connection.busy}
				>
					Connect camera
				</Button>
			</div>
			<p class="mb-2 text-xs font-medium text-muted-foreground">Or choose a method</p>
			<ul class="stagger grid gap-3 sm:grid-cols-2">
				{#each methods as m (m.id)}
					{@const s = support[m.id]}
					<li>
						<button
							type="button"
							onclick={() => choose(m.id)}
							class="flex h-full w-full flex-col rounded-2xl border border-border bg-card p-4 text-left shadow-card transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
						>
							<span class="flex w-full items-center gap-3">
								<span class="grid size-10 place-items-center rounded-xl bg-elevated">
									<m.icon class="size-5 text-primary" aria-hidden="true" />
								</span>
								<span class="font-medium">{METHOD_LABEL[m.id]}</span>
							</span>
							<span class="mt-3 text-sm text-muted-foreground">{m.summary}</span>
							<span class="mt-4">
								{#if s}<FeatureLabel kind={labelFor(m.id)} />{:else}<span
										class="text-xs text-muted-foreground"
									>
										Checking…
									</span>{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{:else if step === 2 && method}
			{@const s = support[method]}
			<Panel title={METHOD_LABEL[method]}>
				{#snippet actions()}
					<Button variant="ghost" size="sm" onclick={() => (step = 1)}><ChevronLeft /> Back</Button>
				{/snippet}

				{#if method === 'wifi-direct'}
					<ol class="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
						<li>
							On the camera, open the network or connection settings and start the smartphone /
							Wi-Fi connection. Menu names differ by model and firmware; your camera’s manual has
							the exact path.
						</li>
						<li>
							On your phone, open <strong class="text-foreground">Settings → Wi-Fi</strong> and join the
							network the camera shows.
						</li>
						<li>
							Enter the camera’s address below. Fujifilm cameras in this mode commonly use <code
								class="font-mono"
							>
								192.168.0.1
							</code>.
						</li>
					</ol>
				{:else if method === 'wifi-network'}
					<ol class="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
						<li>
							Connect the camera to your Wi-Fi network (only some models support joining an access
							point).
						</li>
						<li>Make sure this phone or computer is on the same network.</li>
						<li>
							Find the camera’s IP address in its network settings or your router, and enter it
							below.
						</li>
					</ol>
				{:else if method === 'usb'}
					<ol class="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
						<li>Connect the camera to this computer with a USB data cable and turn it on.</li>
						<li>
							On the camera, set the USB / PC connection mode to
							<strong class="text-foreground">card reader</strong> (menu names differ by model).
						</li>
						<li>
							Keep FujiConnect running with <code class="font-mono">pnpm dev</code>; it starts the
							USB bridge for you.
						</li>
					</ol>
					<p class="mt-3 text-xs text-muted-foreground">
						Over USB you can browse and import photos. Live view, shutter and settings over USB are
						not supported yet. Computer only: phones cannot run the bridge.
					</p>
				{:else if method === 'bluetooth'}
					<div class="mb-3 flex flex-wrap gap-2"><FeatureLabel kind="Experimental" /></div>
					<ol class="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
						<li>
							On the camera, turn Bluetooth on and start <strong class="text-foreground">
								pairing
							</strong>
							(network / Bluetooth settings → pairing registration; names differ by model).
						</li>
						<li>Tap <strong class="text-foreground">Scan</strong> and choose your camera.</li>
						<li>
							Tap <strong class="text-foreground">Connect</strong>. If a pairing code appears,
							confirm it on the camera and on this device.
						</li>
					</ol>
					<p class="mt-3 text-xs text-muted-foreground">
						Bluetooth gives shutter and focus release only; live view, settings and photos need
						Wi-Fi. Protocol ported from the open-source
						<a
							href="https://github.com/gkoh/furble"
							target="_blank"
							rel="noopener noreferrer"
							class="text-primary hover:underline"
						>
							furble
						</a> project; not every model is verified.
					</p>
					{#if getBluetooth()}
						<div class="mt-4 flex flex-wrap items-center gap-2">
							<Button
								class="h-10 rounded-full px-4"
								onclick={() => scanBluetooth()}
								disabled={scanning}
							>
								{#if scanning}<Loader class="animate-spin" />{/if} Scan for camera
							</Button>
							<Button
								variant="ghost"
								class="h-10 rounded-full px-3 text-xs"
								onclick={() => scanBluetooth(true)}
								disabled={scanning}
							>
								Camera not listed? Show all devices
							</Button>
						</div>
						{#if !devices.length}
							<p class="mt-2 text-xs text-muted-foreground">
								Connect is enabled once you have chosen a camera.
							</p>
						{/if}
						{#each devices as d (d.id)}
							<p class="mt-3 rounded-xl bg-muted px-3 py-2 text-sm">
								Selected: <strong>{d.name}</strong>
							</p>
						{/each}
					{/if}
				{:else}
					<SimulationBanner />
					<label
						class="mt-4 flex items-center justify-between gap-4 rounded-xl border border-border p-3 text-sm"
					>
						<span>
							<span class="font-medium">Simulate a failing connection</span>
							<span class="block text-muted-foreground">
								Exercise retries, timeouts and error handling.
							</span>
						</span>
						<Switch bind:checked={simulateFailure} />
					</label>
				{/if}

				{#if method === 'wifi-direct' || method === 'wifi-network'}
					<div class="mt-5 grid gap-1.5">
						<Label for="host">Camera IP address</Label>
						<Input
							id="host"
							bind:value={host}
							inputmode="decimal"
							autocomplete="off"
							aria-invalid={hostError ? 'true' : undefined}
							class="h-11 max-w-xs font-mono"
						/>
						{#if hostError}<p class="text-sm text-destructive">{hostError}</p>{/if}
						<p class="text-xs text-muted-foreground">
							FujiConnect never asks for or stores Wi-Fi passwords; join the network in your phone’s
							settings.
						</p>
					</div>
				{/if}

				{#if s && !s.supported}
					<div
						class="mt-5 flex gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm"
					>
						<Info class="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
						<p><strong>Not possible from this browser yet.</strong> {s.reason}</p>
					</div>
				{/if}

				<div class="mt-6 flex flex-wrap gap-2">
					<Button
						class="h-11 rounded-full px-6"
						onclick={start}
						disabled={method === 'bluetooth' && s?.supported && !devices.length}
					>
						{method === 'simulation'
							? 'Start simulation'
							: method === 'bluetooth'
								? 'Connect'
								: 'Try to connect'}
					</Button>
					{#if method !== 'simulation'}
						<Button
							variant="outline"
							class="h-11 rounded-full px-6"
							onclick={() => choose('simulation')}
						>
							Use Simulation Mode instead
						</Button>
					{/if}
				</div>
			</Panel>
		{:else}
			<Panel title="Connection">
				{#snippet actions()}
					<StatusBadge status={connection.status} simulated={connection.simulated} />
				{/snippet}

				{#if connection.busy}
					<div class="flex items-center gap-3 text-sm">
						<Loader class="size-5 animate-spin text-primary" aria-hidden="true" />
						<p>
							{connection.status === 'reconnecting' ? 'Retrying' : 'Connecting'} — attempt {connection.currentAttempt}
							of {settings.current.connection.maxRetries + 1}
							<span class="block text-xs text-muted-foreground">
								Times out after {Math.max(
									settings.current.connection.timeoutSeconds,
									(connection.adapters[method ?? 'simulation'].minTimeoutMs ?? 0) / 1000
								)}s per attempt.
							</span>
						</p>
					</div>
					<Button
						variant="outline"
						class="mt-5 h-10 rounded-full px-4"
						onclick={() => connection.cancel()}
					>
						Cancel
					</Button>
				{:else if connection.status === 'connected'}
					{#if connection.simulated}<SimulationBanner />{/if}
					<p class="mt-4 text-sm">Connected to <strong>{connection.info?.model}</strong>.</p>
					<div class="mt-5 flex flex-wrap gap-2">
						{#if connection.method === 'usb'}
							<Button href={resolve('/(app)/transfer')} class="h-10 rounded-full px-4">
								Camera photos
							</Button>
						{:else}
							<Button href={resolve('/(app)/remote')} class="h-10 rounded-full px-4">
								Open Remote
							</Button>
						{/if}
						<Button
							href={resolve('/(app)/dashboard')}
							variant="outline"
							class="h-10 rounded-full px-4"
						>
							Home
						</Button>
						<Button
							variant="outline"
							class="h-10 rounded-full px-4"
							onclick={() => connection.disconnect()}
						>
							Disconnect
						</Button>
						{#if connection.simulated}
							<Button
								variant="ghost"
								class="h-10 rounded-full px-4"
								onclick={() => sim.simulateDrop()}
							>
								Simulate signal loss
							</Button>
						{/if}
					</div>
				{:else if connection.status === 'error'}
					<p class="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
						{connection.lastError}
					</p>
					<div class="mt-5 flex flex-wrap gap-2">
						<Button class="h-10 rounded-full px-4" onclick={() => connection.reconnect()}>
							Retry
						</Button>
						<Button variant="outline" class="h-10 rounded-full px-4" onclick={() => (step = 2)}>
							Change settings
						</Button>
						<Button variant="outline" class="h-10 rounded-full px-4" onclick={() => (step = 1)}>
							Other methods
						</Button>
						<Button
							href={resolve('/(app)/diagnostics')}
							variant="ghost"
							class="h-10 rounded-full px-4"
						>
							Diagnostics
						</Button>
					</div>
				{:else}
					<p class="text-sm text-muted-foreground">Not connected.</p>
					<Button class="mt-4 h-10 rounded-full px-4" onclick={() => (step = 1)}>
						Start again
					</Button>
				{/if}
			</Panel>
		{/if}
	</div>

	<aside>
		<Panel title="This browser">
			{#if env}
				<dl class="space-y-2.5 text-sm">
					{#each [['Browser', `${env.browser} ${env.version}`.trim()], ['System', env.os], ['Secure context (HTTPS)', env.secureContext ? 'Yes' : 'No'], ['Web Bluetooth', env.webBluetoothSupported ? (env.webBluetoothAvailable === false ? 'Supported, unavailable' : 'Supported') : 'Not supported'], ['Raw TCP (camera Wi-Fi)', 'Not available in browsers'], ['Network', env.online ? 'Online' : 'Offline']] as [k, v] (k)}
						<div class="flex justify-between gap-3">
							<dt class="text-muted-foreground">{k}</dt>
							<dd class="text-right font-medium">{v}</dd>
						</div>
					{/each}
				</dl>
				{#if env.iosWebKit}
					<p class="mt-4 rounded-xl bg-muted p-3 text-xs text-muted-foreground">
						Every browser on iPhone and iPad uses WebKit, which has no Web Bluetooth. Installing
						FujiConnect to the Home Screen does not change this.
					</p>
				{/if}
			{:else}
				<div class="space-y-2">
					{#each Array(5) as _, i (i)}<div class="h-4 animate-pulse rounded bg-muted"></div>{/each}
				</div>
			{/if}
			<a
				href={resolve('/(app)/diagnostics')}
				class="mt-4 inline-block text-sm text-primary hover:underline"
			>
				Full diagnostics
			</a>
		</Panel>
	</aside>
</div>
