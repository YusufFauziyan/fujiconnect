import { describe, expect, it } from 'vitest';
import {
	BluetoothConnectionAdapter,
	SimulationConnectionAdapter,
	UsbConnectionAdapter,
	WifiConnectionAdapter
} from '#lib/services/connection/adapters.js';
import { ConnectionManager } from './connection.svelte.js';
import { Logger } from './logs.svelte.js';

function setup(
	opts: { delayMs?: number; timeoutMs?: number; maxRetries?: number; autoReconnect?: boolean } = {}
) {
	const simulation = new SimulationConnectionAdapter(opts.delayMs ?? 5);
	const manager = new ConnectionManager(
		{
			usb: new UsbConnectionAdapter(),
			'wifi-direct': new WifiConnectionAdapter('wifi-direct'),
			'wifi-network': new WifiConnectionAdapter('wifi-network'),
			bluetooth: new BluetoothConnectionAdapter(),
			simulation
		},
		() => ({
			timeoutMs: opts.timeoutMs ?? 1000,
			maxRetries: opts.maxRetries ?? 2,
			autoReconnect: opts.autoReconnect ?? true
		}),
		new Logger(null),
		null,
		() => 1
	);
	return { manager, simulation };
}

describe('ConnectionManager', () => {
	it('connects to the simulation and labels it as simulated', async () => {
		const { manager } = setup();
		expect(await manager.connect('simulation')).toBe(true);
		expect(manager.status).toBe('connected');
		expect(manager.info?.simulated).toBe(true);
		expect(manager.camera?.getCapabilities().battery).toBe(false);
		await manager.disconnect();
		expect(manager.status).toBe('disconnected');
	});

	it('retries failures with backoff, then reports an error', async () => {
		const { manager } = setup({ maxRetries: 2 });
		expect(await manager.connect('simulation', { simulateFailure: true })).toBe(false);
		expect(manager.status).toBe('error');
		expect(manager.attempts.map((a) => a.outcome)).toEqual(['failed', 'failed', 'failed']);
		expect(manager.lastError).toMatch(/Simulated connection failure/);
	});

	it('times out slow attempts', async () => {
		const { manager } = setup({ delayMs: 200, timeoutMs: 20, maxRetries: 0 });
		expect(await manager.connect('simulation')).toBe(false);
		expect(manager.attempts[0].outcome).toBe('timeout');
		expect(manager.status).toBe('error');
	});

	it('does not retry unsupported methods (no fake Wi-Fi or Bluetooth)', async () => {
		const { manager } = setup();
		expect(await manager.connect('wifi-direct')).toBe(false);
		expect(manager.attempts).toHaveLength(1);
		expect(manager.attempts[0].outcome).toBe('unsupported');
		expect(manager.lastError).toMatch(/raw TCP/);

		expect(await manager.connect('bluetooth')).toBe(false);
		expect(manager.attempts[0].outcome).toBe('unsupported');
	});

	it('reconnects automatically after the link drops', async () => {
		const { manager, simulation } = setup();
		await manager.connect('simulation');
		simulation.simulateDrop();
		await new Promise((r) => setTimeout(r, 30));
		expect(manager.status).toBe('connected');
		expect(manager.attempts.filter((a) => a.outcome === 'success')).toHaveLength(2);
	});

	it('cancels an attempt in progress', async () => {
		const { manager } = setup({ delayMs: 100 });
		const pending = manager.connect('simulation');
		manager.cancel();
		expect(await pending).toBe(false);
		expect(manager.status).toBe('disconnected');
		expect(manager.attempts[0].outcome).toBe('cancelled');
	});
});
