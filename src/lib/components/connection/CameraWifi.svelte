<script lang="ts">
	import { toast } from 'svelte-sonner';
	import Wifi from '@lucide/svelte/icons/wifi';
	import Copy from '@lucide/svelte/icons/copy';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Loader from '@lucide/svelte/icons/loader-circle';
	import { Button } from '#lib/components/ui/button/index.js';
	import FeatureLabel from '#lib/components/layout/FeatureLabel.svelte';
	import { logger } from '#lib/stores/logs.svelte.js';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { bleIdentity } from '#lib/services/connection/adapters.js';
	import WifiRemote from './WifiRemote.svelte';
	import { FUJI_WIFI_ADDRESS, type FujifilmBleCamera } from '#lib/services/camera/fujifilm-ble.js';
	import {
		bridgeStatus,
		wifiBridgeConnect,
		wifiBridgeJoin,
		wifiBridgeLeave
	} from '#lib/services/camera/usb-bridge.js';

	let { camera }: { camera: FujifilmBleCamera } = $props();

	// Shown only while this page is open; never stored (AGENTS.md: no Wi-Fi passwords at rest).
	let wifi = $state<{ ssid: string; password: string } | null>(null);
	let starting = $state(false);
	let joining = $state(false);
	let reveal = $state(false);
	/** Camera model while the bridge holds a Wi-Fi photo session. */
	let session = $state<string | null>(null);

	// The session lives in the bridge; pick it up again when this page is reopened.
	onMount(async () => {
		const s = await bridgeStatus().catch(() => null);
		if (s?.connected && s.transport === 'wifi') session = s.camera?.model ?? 'Camera';
	});

	async function start() {
		starting = true;
		try {
			wifi = await camera.startWifi((level, message) => logger[level]('bluetooth', message));
			// With the local bridge running, join and connect right away; otherwise show the
			// network so the user can join it by hand.
			if (await bridgeStatus().catch(() => null)) void joinAndConnect();
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			logger.error('bluetooth', `Wi-Fi start failed: ${msg}`);
			toast.error(`The camera did not start Wi-Fi: ${msg}`);
		} finally {
			starting = false;
		}
	}

	async function joinAndConnect() {
		if (!wifi || joining) return;
		joining = true;
		try {
			const bridge = await bridgeStatus();
			if (!bridge) {
				throw new Error('Local bridge is not running. Start with `pnpm dev` or `pnpm bridge`.');
			}
			logger.info('connection', `Joining ${wifi.ssid}…`);
			await wifiBridgeJoin(wifi.ssid, wifi.password);
			// Bluetooth stays connected, like the official app: the camera drops its Wi-Fi session
			// when the Bluetooth link goes away, so this does not switch the app's connection.
			logger.info(
				'connection',
				'Opening the Wi-Fi photo session. Press OK on the camera if asked.'
			);
			const res = await wifiBridgeConnect({ name: bleIdentity() }, AbortSignal.timeout(150_000));
			session = res.camera.model;
			toast.success(`Photos on ${session} are ready over Wi-Fi.`);
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			logger.error('connection', `Wi-Fi join failed: ${msg}`);
			toast.error(msg);
		} finally {
			joining = false;
		}
	}

	async function leave() {
		await wifiBridgeLeave();
		session = null;
		wifi = null;
		toast.success('Left the camera network. Your usual Wi-Fi reconnects in a moment.');
	}

	async function copy(text: string, what: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${what} copied.`);
		} catch {
			toast.error('Could not copy. Select the text instead.');
		}
	}
</script>

<section class="mt-8 border-t border-border pt-5">
	<div class="flex items-center justify-between gap-2">
		<h3 class="flex items-center gap-2 text-sm font-semibold">
			<Wifi class="size-4" aria-hidden="true" /> Camera Wi-Fi
		</h3>
		<FeatureLabel kind="Experimental" />
	</div>
	<p class="mt-1 text-sm text-muted-foreground">
		Ask the camera over Bluetooth to turn on its own Wi-Fi, like the official app does when you open
		photos. This computer then joins it.
	</p>

	{#if session}
		<p class="mt-3 rounded-xl bg-muted/60 p-3 text-sm">
			<span class="font-medium text-success">Wi-Fi photo session open</span> with {session}.
			Bluetooth stays connected for the shutter.
		</p>
		<div class="mt-3 flex flex-wrap items-center gap-2">
			<Button class="h-11 rounded-full px-5" href={resolve('/(app)/transfer')}>Open photos</Button>
			<Button variant="ghost" class="h-10 rounded-full px-4" onclick={leave}>
				Leave camera Wi-Fi
			</Button>
		</div>
		<WifiRemote />
	{:else if !wifi}
		<Button class="mt-3 h-11 rounded-full px-5" disabled={starting} onclick={start}>
			{#if starting}<Loader class="size-4 animate-spin" /> Starting camera Wi-Fi…{:else}Turn on
				camera Wi-Fi{/if}
		</Button>
	{:else}
		<dl class="mt-3 space-y-2 rounded-xl bg-muted/60 p-3 text-sm">
			<div class="flex items-center gap-2">
				<dt class="w-20 shrink-0 text-muted-foreground">Network</dt>
				<dd class="min-w-0 flex-1 truncate font-mono">{wifi.ssid}</dd>
				<button
					type="button"
					class="grid size-9 place-items-center rounded-lg hover:bg-background"
					aria-label="Copy network name"
					onclick={() => copy(wifi!.ssid, 'Network name')}
				>
					<Copy class="size-4" />
				</button>
			</div>
			<div class="flex items-center gap-2">
				<dt class="w-20 shrink-0 text-muted-foreground">Password</dt>
				<dd class="min-w-0 flex-1 truncate font-mono">
					{wifi.password ? (reveal ? wifi.password : '••••••••') : 'none'}
				</dd>
				{#if wifi.password}
					<button
						type="button"
						class="grid size-9 place-items-center rounded-lg hover:bg-background"
						aria-label={reveal ? 'Hide password' : 'Show password'}
						onclick={() => (reveal = !reveal)}
					>
						{#if reveal}<EyeOff class="size-4" />{:else}<Eye class="size-4" />{/if}
					</button>
					<button
						type="button"
						class="grid size-9 place-items-center rounded-lg hover:bg-background"
						aria-label="Copy password"
						onclick={() => copy(wifi!.password, 'Password')}
					>
						<Copy class="size-4" />
					</button>
				{/if}
			</div>
		</dl>
		<ol class="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
			<li>
				This computer joins <strong class="text-foreground">{wifi.ssid}</strong> automatically when the
				local bridge runs. Without it, join from the Wi-Fi menu.
			</li>
			<li>
				If the camera asks, press <strong class="text-foreground">OK</strong> to allow access.
			</li>
			<li>
				Internet pauses while you are on the camera’s network ({FUJI_WIFI_ADDRESS.ip}). Leave camera
				Wi-Fi to return to your usual network.
			</li>
		</ol>
		<div class="mt-3 flex flex-wrap items-center gap-2">
			<Button
				class="h-11 rounded-full px-5"
				disabled={joining || starting}
				onclick={joinAndConnect}
			>
				{#if joining}<Loader class="size-4 animate-spin" /> Joining & connecting…{:else}Join Wi-Fi &
					Connect{/if}
			</Button>
			<Button
				variant="ghost"
				class="h-10 rounded-full px-4"
				onclick={start}
				disabled={starting || joining}
			>
				Ask again
			</Button>
		</div>
	{/if}
</section>
