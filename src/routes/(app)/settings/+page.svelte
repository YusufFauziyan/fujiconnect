<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import { setMode, userPrefersMode } from 'mode-watcher';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Share from '@lucide/svelte/icons/share';
	import SquarePlus from '@lucide/svelte/icons/square-plus';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import Select from '#lib/components/form/Select.svelte';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import Panel from '#lib/components/layout/Panel.svelte';
	import ConfirmDialog from '#lib/components/layout/ConfirmDialog.svelte';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { logger } from '#lib/stores/logs.svelte.js';
	import { photos } from '#lib/stores/photos.svelte.js';
	import { cameraHostSchema } from '#lib/services/connection/host.js';
	import { collectEnvironment, type Environment } from '#lib/services/diagnostics/environment.js';
	import { formatBytes } from '#lib/utils/photos.js';
	import { site } from '#lib/config.js';
	import { withCrossfade } from '#lib/utils/theme.js';

	let env = $state<Environment | null>(null);
	let host = $state(settings.current.connection.cameraHost);
	let hostError = $state<string | null>(null);
	let confirmLibrary = $state(false);
	let confirmReset = $state(false);

	onMount(async () => {
		void photos.load();
		env = await collectEnvironment();
	});

	const themes = [
		{ v: 'light', l: 'Light', icon: Sun },
		{ v: 'dark', l: 'Dark', icon: Moon },
		{ v: 'system', l: 'System', icon: Monitor }
	] as const;

	function saveHost() {
		const r = cameraHostSchema.safeParse(host);
		if (!r.success) {
			hostError = r.error.issues[0].message;
			return;
		}
		hostError = null;
		settings.update((s) => (s.connection.cameraHost = r.data));
		toast.success('Camera address saved.');
	}

	async function requestPersistence() {
		const granted = (await navigator.storage?.persist?.()) ?? false;
		env = await collectEnvironment();
		if (granted) toast.success('Persistent storage granted.');
		else toast.info('The browser declined. On iPhone, installing to the Home Screen helps.');
	}

	const seg = (on: boolean) => [
		'flex h-10 flex-1 items-center justify-center gap-2 rounded-full text-sm transition-colors',
		on ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
	];
	const row = 'flex items-center justify-between gap-4 py-3';
</script>

<PageHeader title="Settings" description="Preferences are stored in this browser." />

<div class="stagger grid gap-4">
	<Panel title="Appearance" description="Saved on this device and applied on every visit.">
		<div class="flex rounded-full bg-muted/60 p-0.5" role="radiogroup" aria-label="Theme">
			{#each themes as t (t.v)}
				<button
					type="button"
					role="radio"
					aria-checked={userPrefersMode.current === t.v}
					class={seg(userPrefersMode.current === t.v)}
					onclick={() => withCrossfade(() => setMode(t.v))}
				>
					<t.icon class="size-4" aria-hidden="true" />{t.l}
				</button>
			{/each}
		</div>
	</Panel>

	<Panel title="Gallery">
		<div class="divide-y divide-border text-sm">
			<div class={row}>
				<span>Grid density</span>
				<Select
					aria-label="Grid density"
					value={settings.current.gallery.density}
					onChange={(v) => settings.update((s) => (s.gallery.density = v))}
					options={[
						{ value: 'comfortable', label: 'Comfortable' },
						{ value: 'compact', label: 'Compact' }
					]}
				/>
			</div>
			<div class={row}>
				<span>Group photos by</span>
				<Select
					aria-label="Group photos by"
					value={settings.current.gallery.groupBy}
					onChange={(v) => settings.update((s) => (s.gallery.groupBy = v))}
					options={[
						{ value: 'day', label: 'Day' },
						{ value: 'month', label: 'Month' },
						{ value: 'none', label: 'No grouping' }
					]}
				/>
			</div>
		</div>
	</Panel>

	<Panel title="Connection">
		<div class="divide-y divide-border text-sm">
			<label class={row}>
				<span>
					Timeout per attempt <span class="block text-xs text-muted-foreground">
						{settings.current.connection.timeoutSeconds} seconds
					</span>
				</span>
				<input
					type="range"
					min="3"
					max="60"
					step="1"
					class="w-36 accent-primary"
					value={settings.current.connection.timeoutSeconds}
					oninput={(e) =>
						settings.update((s) => (s.connection.timeoutSeconds = +e.currentTarget.value))}
				/>
			</label>
			<div class={row}>
				<span>Retries after a failure</span>
				<Select
					aria-label="Retries after a failure"
					class="min-w-24"
					value={String(settings.current.connection.maxRetries)}
					onChange={(v) => settings.update((s) => (s.connection.maxRetries = +v))}
					options={['0', '1', '2', '3', '4', '5'].map((n) => ({ value: n, label: n }))}
				/>
			</div>
			<div class={row}>
				<span>
					Reconnect automatically <span class="block text-xs text-muted-foreground">
						When the connection drops.
					</span>
				</span>
				<Switch
					checked={settings.current.connection.autoReconnect}
					onCheckedChange={(v) => settings.update((s) => (s.connection.autoReconnect = v))}
					aria-label="Reconnect automatically"
				/>
			</div>
			<div class="py-3">
				<label for="host">Camera IP address</label>
				<div class="mt-2 flex gap-2">
					<Input
						id="host"
						bind:value={host}
						class="max-w-48 font-mono"
						inputmode="decimal"
						aria-invalid={hostError ? 'true' : undefined}
					/>
					<Button variant="outline" class="h-11 rounded-full px-4" onclick={saveHost}>Save</Button>
				</div>
				{#if hostError}<p class="mt-1.5 text-destructive">{hostError}</p>{/if}
			</div>
		</div>
	</Panel>

	<Panel title="Privacy">
		<div class="divide-y divide-border text-sm">
			<div class={row}>
				<span>
					Keep connection logs <span class="block text-xs text-muted-foreground">
						Stored only in this browser, never sent.
					</span>
				</span>
				<Switch
					checked={settings.current.privacy.persistLogs}
					onCheckedChange={(v) => {
						settings.update((s) => (s.privacy.persistLogs = v));
						logger.setPersist(v);
					}}
					aria-label="Keep connection logs"
				/>
			</div>
			<p class="py-3 text-muted-foreground">
				FujiConnect makes no third-party requests and has no analytics. Photos never leave this
				device unless you share or download them.
				<a
					href={resolve('/(app)/docs/[slug]', { slug: 'privacy-and-security' })}
					class="text-primary hover:underline"
				>
					Details
				</a>
			</p>
		</div>
	</Panel>

	<Panel title="Storage">
		<dl class="divide-y divide-border text-sm">
			<div class={row}>
				<dt>Photos in library</dt>
				<dd class="font-medium">
					{photos.items.length} · {formatBytes(photos.items.reduce((n, p) => n + p.size, 0))}
				</dd>
			</div>
			<div class={row}>
				<dt>Browser storage used</dt>
				<dd class="font-medium">
					{env?.storage?.usage !== undefined
						? `${formatBytes(env.storage.usage)} of ${formatBytes(env.storage.quota ?? 0)}`
						: 'Unknown'}
				</dd>
			</div>
			<div class={row}>
				<dt>
					Persistent storage <span class="block text-xs text-muted-foreground">
						Protects the library from automatic cleanup.
					</span>
				</dt>
				<dd>
					{#if env?.storage?.persisted}<span class="font-medium text-success">Granted</span>
					{:else}<Button
							variant="outline"
							class="h-9 rounded-full px-3"
							onclick={requestPersistence}
						>
							Request
						</Button>{/if}
				</dd>
			</div>
		</dl>
		<Button
			variant="destructive"
			class="mt-3 h-10 rounded-full px-4"
			disabled={!photos.items.length}
			onclick={() => (confirmLibrary = true)}
		>
			Clear photo library
		</Button>
	</Panel>

	<Panel title="Install app">
		{#if env?.standalone}
			<p class="text-sm text-success">FujiConnect is installed and running as an app.</p>
		{:else}
			<ol class="space-y-2 text-sm text-muted-foreground">
				<li class="flex items-center gap-2">
					1. In Safari, tap <Share class="size-4 text-foreground" aria-label="Share" /> Share.
				</li>
				<li class="flex items-center gap-2">
					2. Choose <SquarePlus class="size-4 text-foreground" aria-hidden="true" />
					<strong class="text-foreground">Add to Home Screen</strong>.
				</li>
				<li>
					3. Tap <strong class="text-foreground">Add</strong>. FujiConnect opens full screen and
					works offline.
				</li>
			</ol>
			<p class="mt-3 text-xs text-muted-foreground">
				Installing does not add Bluetooth support: iOS browsers have no Web Bluetooth.
			</p>
		{/if}
	</Panel>

	<Panel title="About FujiConnect" class="">
		<div id="about" class="grid scroll-mt-24 gap-4 text-sm sm:grid-cols-[1fr_auto]">
			<div class="space-y-2 text-muted-foreground">
				<p>{site.tagline}</p>
				<p>
					An independent project. Not affiliated with, endorsed by or sponsored by FUJIFILM
					Corporation. Fujifilm is a trademark of its owner.
				</p>
				<p>Landing page photography: placeholder images via Lorem Picsum / Unsplash License.</p>
			</div>
			<dl class="space-y-1 sm:text-right">
				<div>
					<dt class="inline text-muted-foreground">Version</dt>
					<dd class="inline font-mono font-medium">{site.version}</dd>
				</div>
				<div>
					<a href={resolve('/(app)/docs')} class="text-primary hover:underline">Documentation</a>
				</div>
				<div>
					<button
						type="button"
						class="text-destructive hover:underline"
						onclick={() => (confirmReset = true)}
					>
						Reset settings
					</button>
				</div>
			</dl>
		</div>
	</Panel>
</div>

<ConfirmDialog
	bind:open={confirmLibrary}
	title="Clear the whole photo library?"
	description="Every photo stored in FujiConnect on this device is deleted. Originals elsewhere are not affected. This cannot be undone."
	confirmLabel="Clear library"
	onConfirm={async () => {
		await photos.clear();
		env = await collectEnvironment();
		toast.success('Photo library cleared.');
	}}
/>
<ConfirmDialog
	bind:open={confirmReset}
	title="Reset all settings?"
	description="Gallery, connection and privacy preferences return to their defaults. Photos and logs are kept."
	confirmLabel="Reset"
	onConfirm={() => {
		settings.reset();
		host = settings.current.connection.cameraHost;
		logger.setPersist(settings.current.privacy.persistLogs);
		toast.success('Settings reset.');
	}}
/>
