<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import Copy from '@lucide/svelte/icons/copy';
	import Download from '@lucide/svelte/icons/download';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Play from '@lucide/svelte/icons/play';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import ScrollText from '@lucide/svelte/icons/scroll-text';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import Panel from '#lib/components/layout/Panel.svelte';
	import EmptyState from '#lib/components/layout/EmptyState.svelte';
	import ConfirmDialog from '#lib/components/layout/ConfirmDialog.svelte';
	import StatusBadge from '#lib/components/connection/StatusBadge.svelte';
	import { connection } from '#lib/stores/connection.svelte.js';
	import { logger } from '#lib/stores/logs.svelte.js';
	import { collectEnvironment, type Environment } from '#lib/services/diagnostics/environment.js';
	import { METHOD_LABEL, type ConnectionMethod } from '#lib/types/camera.js';
	import { downloadBlob } from '#lib/utils/download.js';
	import { formatBytes, formatDateTime } from '#lib/utils/photos.js';
	import { site } from '#lib/config.js';

	let env = $state<Environment | null>(null);
	let confirmClear = $state(false);
	let checking = $state(false);
	type Check = { name: string; result: 'pass' | 'fail' | 'warn'; detail: string };
	let checks = $state<Check[]>([]);

	onMount(async () => (env = await collectEnvironment()));

	const rows = $derived(
		env
			? ([
					['Browser', `${env.browser} ${env.version}`.trim()],
					['Operating system', env.os],
					['Web Bluetooth support', env.webBluetoothSupported ? 'Yes' : 'No'],
					[
						'Web Bluetooth availability',
						env.webBluetoothAvailable === null
							? 'Unknown'
							: env.webBluetoothAvailable
								? 'Available'
								: 'Unavailable'
					],
					['Secure context', env.secureContext ? 'Yes (HTTPS or localhost)' : 'No'],
					['Online', env.online ? 'Yes' : 'No'],
					['Network type', env.network?.effectiveType ?? 'Not reported by this browser'],
					[
						'Downlink / RTT',
						env.network?.downlink
							? `${env.network.downlink} Mbps / ${env.network.rtt} ms`
							: 'Not reported'
					],
					['Installed app (standalone)', env.standalone ? 'Yes' : 'No'],
					['IndexedDB', env.indexedDb ? 'Available' : 'Unavailable'],
					[
						'Storage used',
						env.storage?.usage !== undefined
							? `${formatBytes(env.storage.usage)} of ${formatBytes(env.storage.quota ?? 0)}`
							: 'Unknown'
					],
					['Persistent storage', env.storage?.persisted ? 'Granted' : 'Not granted'],
					['Share sheet with files', env.webShareFiles ? 'Yes' : 'No']
				] as const)
			: []
	);

	async function runChecks() {
		checking = true;
		env = await collectEnvironment();
		const out: Check[] = [
			{
				name: 'Network',
				result: env.online ? 'pass' : 'fail',
				detail: env.online ? 'The device reports a network connection.' : 'The device is offline.'
			},
			{
				name: 'Secure context',
				result: env.secureContext ? 'pass' : 'warn',
				detail: env.secureContext
					? 'Required for Bluetooth, the service worker and the share sheet.'
					: 'Open FujiConnect over HTTPS for full functionality.'
			},
			{
				name: 'Local storage (IndexedDB)',
				result: env.indexedDb ? 'pass' : 'fail',
				detail: env.indexedDb
					? 'The photo library can be stored on this device.'
					: 'This browser blocks IndexedDB (private mode?).'
			}
		];
		for (const id of Object.keys(connection.adapters) as ConnectionMethod[]) {
			const s = await connection.adapters[id].isSupported();
			out.push({
				name: METHOD_LABEL[id],
				result: s.supported ? 'pass' : 'warn',
				detail: s.supported ? 'Available in this browser.' : s.reason
			});
		}
		checks = out;
		checking = false;
		logger.info(
			'diagnostics',
			`Ran ${out.length} checks: ${out.filter((c) => c.result === 'pass').length} passed.`
		);
	}

	function report() {
		return {
			app: `${site.name} ${site.version}`,
			generatedAt: new Date().toISOString(),
			environment: env,
			connection: {
				status: connection.status,
				method: connection.method,
				simulated: connection.simulated,
				lastError: connection.lastError,
				lastConnection: connection.lastConnection,
				attempts: connection.attempts
			},
			checks,
			logs: logger.entries
		};
	}

	async function copyReport() {
		try {
			await navigator.clipboard.writeText(JSON.stringify(report(), null, 2));
			toast.success('Diagnostic report copied to the clipboard.');
		} catch {
			toast.error('Copy failed. Use “Export logs” instead.');
		}
	}

	function exportLogs() {
		downloadBlob(
			new Blob([JSON.stringify(report(), null, 2)], { type: 'application/json' }),
			`fujiconnect-diagnostics-${Date.now()}.json`
		);
	}

	const icon = { pass: CircleCheck, fail: CircleX, warn: CircleAlert };
	const tone = { pass: 'text-success', fail: 'text-destructive', warn: 'text-warning' };
	const levelTone = { info: 'text-primary', warn: 'text-warning', error: 'text-destructive' };
</script>

<PageHeader
	title="Diagnostics"
	description="What this browser supports, connection state and logs."
>
	{#snippet actions()}
		<Button variant="outline" class="h-10 rounded-full px-4" onclick={copyReport}>
			<Copy /> Copy report
		</Button>
		<Button variant="outline" class="h-10 rounded-full px-4" onclick={exportLogs}>
			<Download /> Export
		</Button>
	{/snippet}
</PageHeader>

<p class="mb-4 flex items-start gap-2 text-sm text-muted-foreground">
	<ShieldCheck class="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
	Diagnostics stay on this device. Nothing is sent anywhere; copying or exporting is always your choice.
</p>

<div class="stagger grid gap-4">
	<Panel title="Environment">
		{#if env}
			<dl class="divide-y divide-border text-sm">
				{#each rows as [k, v] (k)}
					<div class="flex justify-between gap-4 py-2">
						<dt class="text-muted-foreground">{k}</dt>
						<dd class="text-right font-medium">{v}</dd>
					</div>
				{/each}
			</dl>
		{:else}
			<div class="space-y-3">
				{#each Array(8) as _, i (i)}<div class="h-4 animate-pulse rounded bg-muted"></div>{/each}
			</div>
		{/if}
	</Panel>

	<div class="grid content-start gap-4">
		<Panel title="Connection">
			{#snippet actions()}<StatusBadge
					status={connection.status}
					simulated={connection.simulated}
				/>{/snippet}
			<dl class="space-y-2 text-sm">
				<div class="flex justify-between gap-4">
					<dt class="text-muted-foreground">Method</dt>
					<dd class="font-medium">{connection.method ? METHOD_LABEL[connection.method] : '—'}</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-muted-foreground">Camera</dt>
					<dd class="font-medium">{connection.info?.model ?? '—'}</dd>
				</div>
				<div class="gap-4">
					<dt class="text-muted-foreground">Last error</dt>
					<dd class="mt-1 font-medium break-words {connection.lastError ? 'text-destructive' : ''}">
						{connection.lastError ?? 'None'}
					</dd>
				</div>
			</dl>
		</Panel>

		<Panel title="Connection checks" description="Re-test what this browser can do right now.">
			{#snippet actions()}
				<Button class="h-9 rounded-full px-4" onclick={runChecks} disabled={checking}>
					<Play />
					{checking ? 'Running…' : 'Run'}
				</Button>
			{/snippet}
			{#if checks.length}
				<ul class="space-y-3">
					{#each checks as c (c.name)}
						{@const Icon = icon[c.result]}
						<li class="flex gap-3 text-sm">
							<Icon class="mt-0.5 size-4 shrink-0 {tone[c.result]}" aria-label={c.result} />
							<div>
								<p class="font-medium">{c.name}</p>
								<p class="text-muted-foreground">{c.detail}</p>
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-muted-foreground">Not run yet.</p>
			{/if}
		</Panel>
	</div>

	<Panel title="Retry history">
		{#snippet actions()}
			{#if connection.attempts.length}<Button
					variant="ghost"
					size="sm"
					onclick={() => connection.clearHistory()}
				>
					Clear
				</Button>{/if}
		{/snippet}
		{#if connection.attempts.length === 0}
			<p class="text-sm text-muted-foreground">No connection attempts in this session.</p>
		{:else}
			<ol class="divide-y divide-border text-sm">
				{#each connection.attempts as a, i (a.at + i)}
					<li class="py-2">
						<div class="flex justify-between gap-3">
							<span class="font-medium">{METHOD_LABEL[a.method]} · attempt {a.attempt}</span>
							<span
								class={a.outcome === 'success'
									? 'text-success'
									: a.outcome === 'cancelled'
										? 'text-muted-foreground'
										: 'text-destructive'}
							>
								{a.outcome}
							</span>
						</div>
						<p class="text-xs text-muted-foreground">
							{formatDateTime(a.at)}{a.error ? ` — ${a.error}` : ''}
						</p>
					</li>
				{/each}
			</ol>
		{/if}
	</Panel>

	<Panel
		title="Logs"
		description={`${logger.entries.length} entries, stored only in this browser.`}
	>
		{#snippet actions()}
			{#if logger.entries.length}<Button
					variant="ghost"
					size="sm"
					class="text-destructive"
					onclick={() => (confirmClear = true)}
				>
					<Trash /> Clear
				</Button>{/if}
		{/snippet}
		{#if logger.entries.length === 0}
			<EmptyState
				icon={ScrollText}
				title="No logs"
				description="Connection and import events will appear here."
			/>
		{:else}
			<ol class="max-h-96 space-y-2 overflow-y-auto font-mono text-xs">
				{#each logger.entries as e (e.id)}
					<li class="rounded-lg bg-muted/60 px-2.5 py-1.5">
						<span class="text-muted-foreground">{new Date(e.at).toLocaleTimeString()}</span>
						<span class="font-semibold uppercase {levelTone[e.level]}">{e.level}</span>
						<span class="text-muted-foreground">[{e.source}]</span>
						<span class="break-words">{e.message}</span>
					</li>
				{/each}
			</ol>
		{/if}
	</Panel>
</div>

<ConfirmDialog
	bind:open={confirmClear}
	title="Clear all logs?"
	description="This removes every log entry stored in this browser. It cannot be undone."
	confirmLabel="Clear logs"
	onConfirm={() => {
		logger.clear();
		toast.success('Logs cleared.');
	}}
/>
