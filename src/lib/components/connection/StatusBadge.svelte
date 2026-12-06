<script lang="ts">
	import type { ConnectionStatus } from '#lib/types/camera.js';

	let { status, simulated = false }: { status: ConnectionStatus; simulated?: boolean } = $props();

	const meta: Record<ConnectionStatus, { label: string; cls: string; dot: string }> = {
		disconnected: {
			label: 'Disconnected',
			cls: 'bg-muted text-muted-foreground',
			dot: 'bg-muted-foreground/60'
		},
		connecting: {
			label: 'Connecting',
			cls: 'bg-primary-soft text-primary',
			dot: 'bg-primary animate-pulse'
		},
		connected: { label: 'Connected', cls: 'bg-success/12 text-success', dot: 'bg-success' },
		reconnecting: {
			label: 'Reconnecting',
			cls: 'bg-warning/12 text-warning',
			dot: 'bg-warning animate-pulse'
		},
		error: { label: 'Error', cls: 'bg-destructive/10 text-destructive', dot: 'bg-destructive' }
	};
	const m = $derived(meta[status]);
</script>

<span
	class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap {m.cls}"
	role="status"
>
	<span class="size-1.5 rounded-full {m.dot}" aria-hidden="true"></span>
	{m.label}{#if simulated && status === 'connected'}&nbsp;· Simulation{/if}
</span>
