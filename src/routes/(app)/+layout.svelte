<script lang="ts">
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import Brand from '#lib/components/layout/Brand.svelte';
	import ThemeToggle from '#lib/components/layout/ThemeToggle.svelte';
	import ConnectionPill from '#lib/components/connection/ConnectionPill.svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import { isActive } from '#lib/nav.js';
	import { onMount } from 'svelte';
	import type { BluetoothConnectionAdapter } from '#lib/services/connection/adapters.js';
	import { connection } from '#lib/stores/connection.svelte.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// The connection lives in memory; after a reload, quietly re-attach a camera that was on USB
	// or Bluetooth (via navigator.bluetooth.getDevices(), if the browser remembers the permission).
	onMount(() => {
		if (connection.status === 'disconnected') {
			if (connection.lastConnection?.method === 'usb') {
				void connection.connect('usb');
			} else if (connection.lastConnection?.method === 'bluetooth') {
				const bt = connection.adapters.bluetooth as BluetoothConnectionAdapter;
				void bt.restore().then((ok) => {
					if (ok && connection.status === 'disconnected') void connection.connect('bluetooth');
				});
			}
		}
		const onHide = () => {
			if (connection.method === 'bluetooth' && connection.status === 'connected') {
				void connection.disconnect();
			}
		};
		window.addEventListener('pagehide', onHide);
		return () => window.removeEventListener('pagehide', onHide);
	});
	const inDocs = $derived(isActive(page.url.pathname, resolve('/(app)/docs')));
</script>

<!-- One app-style layout on every screen size: header, single column, bottom tab bar. -->
<div class="flex min-h-dvh flex-col">
	<header
		class="sticky top-0 z-30 border-b border-border bg-background/85 pt-safe backdrop-blur-xl"
	>
		<div class="mx-auto flex h-14 max-w-xl items-center gap-2 pr-2 pl-4">
			<Brand />
			<div class="ml-auto"><ConnectionPill /></div>
			<a
				href={resolve('/(app)/docs')}
				aria-label="Documentation"
				title="Documentation"
				aria-current={inDocs ? 'page' : undefined}
				class={[
					'inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
					inDocs
						? 'bg-primary-soft text-primary'
						: 'text-muted-foreground hover:bg-muted hover:text-foreground'
				]}
			>
				<BookOpen class="size-[1.1rem]" aria-hidden="true" />
			</a>
			<ThemeToggle />
		</div>
	</header>

	<!-- Bottom padding clears the floating tab bar (h-16 + gap) plus the home-indicator inset. -->
	<main
		class="mx-auto w-full max-w-xl flex-1 px-4 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))]"
	>
		<!-- Re-keyed per page so each new page plays the enter animation. -->
		{#key page.url.pathname}
			<div class="page-enter">{@render children()}</div>
		{/key}
	</main>
</div>

<BottomNav />
