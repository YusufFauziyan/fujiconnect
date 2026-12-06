<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { onNavigate } from '$app/navigation';
	import { navigating } from '$app/state';
	import { ModeWatcher } from 'mode-watcher';
	import { toast } from 'svelte-sonner';
	import favicon from '#lib/assets/favicon.svg';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import { logger } from '#lib/stores/logs.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Landing <-> app: cross-fade via the View Transitions API where available.
	// Inside the app shell the (app) layout animates the new page itself: a page snapshot would be
	// drawn over the header and tab bar and jump when the old page was scrolled.
	const inApp = (id: string | null | undefined) => !!id?.startsWith('/(app)');
	onNavigate((navigation) => {
		// html has scroll-behavior: smooth for in-page anchors; the scroll reset on a page change
		// must be instant, or the old position visibly scrolls away under the new page.
		const root = document.documentElement;
		root.style.scrollBehavior = 'auto';
		void navigation.complete
			.finally(() => requestAnimationFrame(() => root.style.removeProperty('scroll-behavior')))
			.catch(() => {});
		if (
			!document.startViewTransition ||
			navigation.from?.url.pathname === navigation.to?.url.pathname ||
			(inApp(navigation.from?.route.id) && inApp(navigation.to?.route.id))
		)
			return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	onMount(() => {
		logger.setPersist(settings.current.privacy.persistLogs);
		void registerServiceWorker();
	});

	async function registerServiceWorker() {
		if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
		try {
			const reg = await navigator.serviceWorker.register('/service-worker.js');
			const offerUpdate = (worker: ServiceWorker) =>
				toast('A new version of FujiConnect is ready.', {
					duration: Infinity,
					action: { label: 'Reload', onClick: () => worker.postMessage({ type: 'SKIP_WAITING' }) }
				});
			if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
			reg.addEventListener('updatefound', () => {
				const worker = reg.installing;
				worker?.addEventListener('statechange', () => {
					if (worker.state === 'installed' && navigator.serviceWorker.controller)
						offerUpdate(worker);
				});
			});
			let reloaded = false;
			navigator.serviceWorker.addEventListener('controllerchange', () => {
				if (reloaded) return;
				reloaded = true;
				location.reload();
			});
		} catch (e) {
			logger.warn(
				'pwa',
				`Service worker registration failed: ${e instanceof Error ? e.message : String(e)}`
			);
		}
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<ModeWatcher defaultMode="light" themeColors={{ light: '#f6f7f9', dark: '#101318' }} />

{#if navigating.to}
	<div class="fixed inset-x-0 top-0 z-[100] h-0.5" aria-hidden="true">
		<div class="progress-bar h-full bg-primary"></div>
	</div>
{/if}

{@render children()}

<Toaster position="top-center" />
