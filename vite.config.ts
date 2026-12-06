import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { spawn, type ChildProcess } from 'node:child_process';
import { connect } from 'node:net';
import type { Plugin } from 'vite';

/**
 * Starts the USB bridge (bridge/usb-bridge.ts) next to `pnpm dev` / `pnpm preview`, so connecting
 * a camera over USB needs no extra terminal. Skipped when one is already running, and in tests.
 */
function usbBridge(): Plugin {
	let child: ChildProcess | undefined;
	const running = () =>
		new Promise<boolean>((resolve) => {
			const socket = connect(5180, '127.0.0.1');
			socket.once('connect', () => (socket.destroy(), resolve(true)));
			socket.once('error', () => resolve(false));
		});
	const start = async () => {
		if (process.env.VITEST || child || (await running())) return;
		child = spawn(process.execPath, ['bridge/usb-bridge.ts'], { stdio: 'inherit' });
		child.on('exit', () => (child = undefined));
	};
	const stop = () => child?.kill();
	process.once('exit', stop);
	return {
		name: 'fujiconnect-usb-bridge',
		configureServer(server) {
			void start();
			server.httpServer?.once('close', stop);
		},
		configurePreviewServer(server) {
			void start();
			server.httpServer?.once('close', stop);
		}
	};
}

export default defineConfig({
	plugins: [
		tailwindcss(),
		usbBridge(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Fully static build: every page is prerendered, so the PWA works offline and
			// the app can be hosted on any static host (HTTPS required for PWA features).
			adapter: adapter({ fallback: '404.html' }),
			// Registered manually in the root layout so updates can be surfaced to the user.
			serviceWorker: { register: false }
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'bridge/**/*.{test,spec}.ts'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
