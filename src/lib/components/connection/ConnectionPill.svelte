<script lang="ts">
	import { resolve } from '$app/paths';
	import { connection } from '#lib/stores/connection.svelte.js';
	import StatusBadge from './StatusBadge.svelte';
</script>

<a href={resolve('/(app)/connect')} class="rounded-full" aria-label="Camera connection status">
	<StatusBadge status={connection.status} simulated={connection.simulated} />
</a>
