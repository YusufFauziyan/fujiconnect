import { z } from 'zod';
import type {
	CameraAdapter,
	CameraInfo,
	ConnectionAdapter,
	ConnectionMethod,
	ConnectionStatus
} from '#lib/types/camera.js';
import { TimeoutError, UnsupportedError } from '#lib/types/camera.js';
import { createAdapters } from '#lib/services/connection/adapters.js';
import { Logger, logger as appLogger } from './logs.svelte.js';
import { settings as appSettings } from './settings.svelte.js';
import { nowIso } from '#lib/utils/time.js';
import { readLocal, writeLocal } from '#lib/utils/local.js';

export type Attempt = {
	at: string;
	method: ConnectionMethod;
	attempt: number;
	outcome: 'success' | 'failed' | 'timeout' | 'unsupported' | 'cancelled';
	error?: string;
};

export type ConnectionPolicy = { timeoutMs: number; maxRetries: number; autoReconnect: boolean };

const lastSchema = z.object({
	at: z.string(),
	method: z.enum(['usb', 'wifi-direct', 'wifi-network', 'bluetooth', 'simulation']),
	model: z.string(),
	simulated: z.boolean()
});
export type LastConnection = z.infer<typeof lastSchema>;
const LAST_KEY = 'fujiconnect:last-connection';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Owns the connection lifecycle: connect, timeout, retry with backoff, reconnect after a drop,
 * disconnect. UI reads its reactive fields; adapters stay behind the ConnectionAdapter interface.
 */
export class ConnectionManager {
	status = $state<ConnectionStatus>('disconnected');
	method = $state<ConnectionMethod | null>(null);
	camera = $state.raw<CameraAdapter | null>(null);
	info = $state<CameraInfo | null>(null);
	lastError = $state<string | null>(null);
	attempts = $state<Attempt[]>([]);
	lastConnection = $state<LastConnection | null>(null);
	currentAttempt = $state(0);

	private controller: AbortController | null = null;
	private lastHost: string | undefined;
	private lastSimulateFailure = false;

	constructor(
		readonly adapters: Record<ConnectionMethod, ConnectionAdapter>,
		private readonly policy: () => ConnectionPolicy,
		private readonly log: Logger,
		private readonly persistKey: string | null = LAST_KEY,
		private readonly backoffMs = (attempt: number) => 1000 * 2 ** (attempt - 1)
	) {
		if (persistKey) this.lastConnection = readLocal(persistKey, lastSchema.nullable(), null);
		for (const adapter of Object.values(adapters)) {
			adapter.onConnectionLost = (reason) => void this.handleLost(adapter.id, reason);
		}
	}

	get simulated() {
		return this.info?.simulated ?? this.method === 'simulation';
	}

	get busy() {
		return this.status === 'connecting' || this.status === 'reconnecting';
	}

	async connect(method: ConnectionMethod, opts: { host?: string; simulateFailure?: boolean } = {}) {
		if (this.busy) return false;
		if (this.status === 'connected') await this.disconnect();
		this.method = method;
		this.lastHost = opts.host;
		this.lastSimulateFailure = opts.simulateFailure ?? false;
		this.lastError = null;
		this.status = 'connecting';
		this.log.info('connection', `Connecting via ${this.adapters[method].label}…`);
		return this.run(method);
	}

	/** Reconnect using the last method and options. */
	async reconnect() {
		if (!this.method || this.busy) return false;
		this.status = 'reconnecting';
		this.log.info('connection', 'Reconnecting…');
		return this.run(this.method);
	}

	cancel() {
		this.controller?.abort(new DOMException('Cancelled by user', 'AbortError'));
	}

	async disconnect() {
		this.cancel();
		const adapter = this.method ? this.adapters[this.method] : null;
		await this.camera?.disconnect();
		await adapter?.disconnect();
		if (this.status !== 'disconnected') this.log.info('connection', 'Disconnected.');
		this.camera = null;
		this.info = null;
		this.status = 'disconnected';
		this.currentAttempt = 0;
	}

	clearHistory() {
		this.attempts = [];
		this.lastError = null;
	}

	private async run(method: ConnectionMethod): Promise<boolean> {
		const { maxRetries } = this.policy();
		const adapter = this.adapters[method];
		const timeoutMs = Math.max(this.policy().timeoutMs, adapter.minTimeoutMs ?? 0);

		for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
			this.currentAttempt = attempt;
			const controller = new AbortController();
			this.controller = controller;
			const timer = setTimeout(() => controller.abort(new TimeoutError()), timeoutMs);
			try {
				const support = await adapter.isSupported();
				if (!support.supported) throw new UnsupportedError(support.reason);
				const camera = await adapter.connect({
					host: this.lastHost,
					simulateFailure: this.lastSimulateFailure,
					signal: controller.signal
				});
				clearTimeout(timer);
				this.camera = camera;
				this.info = camera.getCameraInfo();
				this.status = 'connected';
				this.record(method, attempt, 'success');
				this.lastConnection = {
					at: nowIso(),
					method,
					model: this.info.model,
					simulated: this.info.simulated
				};
				if (this.persistKey) writeLocal(this.persistKey, this.lastConnection);
				this.log.info(
					'connection',
					`Connected to ${this.info.model}${this.info.simulated ? ' (simulation)' : ''}.`
				);
				return true;
			} catch (e) {
				clearTimeout(timer);
				const reason = controller.signal.reason as unknown;
				const err = reason instanceof TimeoutError ? reason : e;
				const message = err instanceof Error ? err.message : String(err);

				if (err instanceof DOMException && err.name === 'AbortError') {
					this.record(method, attempt, 'cancelled');
					this.log.warn('connection', 'Connection attempt cancelled.');
					this.status = 'disconnected';
					return false;
				}
				if (err instanceof UnsupportedError) {
					this.record(method, attempt, 'unsupported', message);
					this.fail(message);
					return false;
				}
				const outcome = err instanceof TimeoutError ? 'timeout' : 'failed';
				this.record(method, attempt, outcome, message);
				this.log.error('connection', `Attempt ${attempt} failed: ${message}`);
				if (attempt <= maxRetries) {
					this.status = 'reconnecting';
					await sleep(this.backoffMs(attempt));
					if (this.status !== 'reconnecting') return false; // cancelled or disconnected meanwhile
				} else {
					this.fail(message);
					return false;
				}
			} finally {
				if (this.controller === controller) this.controller = null;
			}
		}
		return false;
	}

	private fail(message: string) {
		this.lastError = message;
		this.status = 'error';
		this.camera = null;
		this.info = null;
		this.log.error('connection', message);
	}

	private record(
		method: ConnectionMethod,
		attempt: number,
		outcome: Attempt['outcome'],
		error?: string
	) {
		this.attempts = [{ at: nowIso(), method, attempt, outcome, error }, ...this.attempts].slice(
			0,
			50
		);
	}

	private async handleLost(method: ConnectionMethod, reason: string) {
		if (this.method !== method || this.status !== 'connected') return;
		this.log.warn('connection', `Connection lost: ${reason}`);
		this.camera = null;
		this.info = null;
		if (this.policy().autoReconnect) {
			await this.reconnect();
		} else {
			this.lastError = `Connection lost: ${reason}`;
			this.status = 'error';
		}
	}
}

export const connection = new ConnectionManager(
	createAdapters(),
	() => ({
		timeoutMs: appSettings.current.connection.timeoutSeconds * 1000,
		maxRetries: appSettings.current.connection.maxRetries,
		autoReconnect: appSettings.current.connection.autoReconnect
	}),
	appLogger
);
