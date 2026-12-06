/// <reference lib="webworker" />
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `fujiconnect-${version}`;

// The whole app is prerendered, so caching build output + static files + pages makes it work offline.
const abs = (p: string) => '/' + p.replace(/^\//, '');
const ASSETS = [...immutable, ...assets, ...prerendered].map((e) => abs(e.path));
const OFFLINE_PAGE = '/offline';

sw.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then(async (keys) => {
			for (const key of keys) if (key !== CACHE) await caches.delete(key);
			await sw.clients.claim();
		})
	);
});

// The page asks the waiting worker to take over when the user accepts the update.
sw.addEventListener('message', (event) => {
	if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	// Only same-origin requests are handled; nothing is fetched from or sent to third parties.
	if (url.origin !== sw.location.origin) return;

	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			const path = url.pathname;
			const cached = (await cache.match(path)) ?? (await cache.match(`${path}.html`));
			if (
				cached &&
				ASSETS.some((a) => a === path || a === `${path}.html` || (path === '/' && a === '/'))
			) {
				return cached;
			}
			try {
				const response = await fetch(request);
				if (response.ok && response.type === 'basic') void cache.put(request, response.clone());
				return response;
			} catch {
				if (cached) return cached;
				if (request.mode === 'navigate') {
					const offline =
						(await cache.match(OFFLINE_PAGE)) ?? (await cache.match(`${OFFLINE_PAGE}.html`));
					if (offline) return offline;
				}
				return new Response('Offline', { status: 503, statusText: 'Offline' });
			}
		})()
	);
});
