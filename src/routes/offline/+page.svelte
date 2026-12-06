<script lang="ts">
	import { resolve } from '$app/paths';
	import WifiOff from '@lucide/svelte/icons/wifi-off';
	import { Button } from '#lib/components/ui/button/index.js';
</script>

<svelte:head><title>Offline · FujiConnect</title></svelte:head>

<main class="grid min-h-dvh place-items-center px-6 text-center">
	<div class="page-enter max-w-sm">
		<span
			class="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-elevated text-muted-foreground"
		>
			<WifiOff class="size-6" aria-hidden="true" />
		</span>
		<h1 class="text-xl font-semibold">You are offline</h1>
		<p class="mt-2 text-sm text-muted-foreground">
			This page has not been saved for offline use yet. Your photo library and the pages you have
			opened before still work.
		</p>
		<Button href={resolve('/(app)/library')} class="mt-6 h-11 rounded-full px-6">
			Open Library
		</Button>
	</div>
</main>
