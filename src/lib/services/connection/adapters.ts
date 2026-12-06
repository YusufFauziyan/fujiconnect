import type {
	CameraAdapter,
	ConnectOptions,
	ConnectionAdapter,
	ConnectionCapabilities,
	ConnectionMethod,
	ConnectionStatus,
	DiscoveredDevice,
	SupportResult
} from '#lib/types/camera.js';
import { UnsupportedError } from '#lib/types/camera.js';
import { z } from 'zod';
import { MockCameraAdapter } from '#lib/services/camera/mock-camera-adapter.js';
import {
	FUJIFILM_COMPANY_ID,
	FUJIFILM_OPTIONAL_SERVICES,
	connectFujifilm,
	hex,
	tokenFromManufacturerData,
	type Bytes
} from '#lib/services/camera/fujifilm-ble.js';
import { logger as appLogger } from '#lib/stores/logs.svelte.js';
import { UsbCamera } from '#lib/services/camera/usb-camera.js';
import {
	bridgeStatus,
	wifiBridgeConnect,
	wifiBridgeDisconnect,
	wifiBridgeLeave
} from '#lib/services/camera/usb-bridge.js';
import { readLocal, writeLocal } from '#lib/utils/local.js';

/**
 * Fujifilm cameras speak a proprietary PTP/IP variant over raw TCP (port 55740, camera usually at
 * 192.168.0.1). Web pages cannot open raw TCP sockets in any browser, so a browser alone can never
 * talk to the camera over Wi-Fi. A native bridge or local companion service is required.
 */
export const RAW_TCP_REASON =
	'Fujifilm cameras use a proprietary protocol over raw TCP (port 55740). Browsers cannot open raw TCP connections, so this needs a native bridge or local companion app.';

export function getBluetooth(): Bluetooth | undefined {
	if (typeof navigator === 'undefined') return undefined;
	return (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
}

/** Wi-Fi to the camera's own access point, or to a shared network, via the local bridge. */
export class WifiConnectionAdapter implements ConnectionAdapter {
	readonly id: ConnectionMethod;
	readonly label: string;
	/** Allows time to press OK on the camera and answer its Yes/No dialog. */
	readonly minTimeoutMs = 150_000;
	onConnectionLost?: (reason: string) => void;
	private status: ConnectionStatus = 'disconnected';

	constructor(mode: 'wifi-direct' | 'wifi-network') {
		this.id = mode;
		this.label = mode === 'wifi-direct' ? 'Wi-Fi Direct' : 'Existing Wi-Fi network';
	}

	async isSupported(): Promise<SupportResult> {
		if (typeof window === 'undefined') return { supported: false, reason: RAW_TCP_REASON };
		try {
			if (await bridgeStatus()) return { supported: true };
		} catch (e) {
			return { supported: false, reason: e instanceof Error ? e.message : String(e) };
		}
		return { supported: false, reason: RAW_TCP_REASON };
	}

	getConnectionCapabilities(): ConnectionCapabilities {
		return { method: this.id, realCamera: true, canDiscover: false };
	}

	async discover(): Promise<DiscoveredDevice[]> {
		return [];
	}

	async connect(options: ConnectOptions = {}): Promise<CameraAdapter> {
		this.status = 'connecting';
		try {
			const res = await wifiBridgeConnect(
				{ host: options.host, name: bleIdentity() },
				options.signal
			);
			this.status = 'connected';
			return new UsbCamera(res.camera);
		} catch (e) {
			this.status = 'error';
			throw e;
		}
	}

	async disconnect() {
		// Leaving the camera's own network brings back the internet.
		await (this.id === 'wifi-direct' ? wifiBridgeLeave() : wifiBridgeDisconnect());
		this.status = 'disconnected';
	}

	getConnectionStatus(): ConnectionStatus {
		return this.status;
	}
}

const BLE_ID_KEY = 'fujiconnect:ble-identity';
const BLE_DEVICE_KEY = 'fujiconnect:ble-device-id';

/** Name this browser shows up as on the camera; same shape as furble's "furble-xxxxx". */
export function bleIdentity() {
	let id = readLocal(BLE_ID_KEY, z.string().regex(/^fujicn-[0-9a-f]{5}$/), '');
	if (!id) {
		const n = crypto.getRandomValues(new Uint32Array(1))[0] & 0xfffff;
		id = `fujicn-${n.toString(16).padStart(5, '0')}`;
		writeLocal(BLE_ID_KEY, id);
	}
	return id;
}

/**
 * EXPERIMENTAL. Bluetooth shutter remote for Fujifilm cameras via Web Bluetooth (Chrome/Edge on
 * desktop and Android; never iOS). Protocol ported from furble, see fujifilm-ble.ts.
 */
export class BluetoothConnectionAdapter implements ConnectionAdapter {
	readonly id = 'bluetooth' as const;
	readonly label = 'Bluetooth';
	/** Pairing may wait for the user to confirm a code on the camera and the computer. */
	readonly minTimeoutMs = 60_000;
	onConnectionLost?: (reason: string) => void;

	private device: BluetoothDevice | null = null;
	private token: Bytes | null = null;
	private status: ConnectionStatus = 'disconnected';
	private closing = false;

	async isSupported(): Promise<SupportResult> {
		const bt = getBluetooth();
		if (!bt) {
			return {
				supported: false,
				reason:
					'This browser has no Web Bluetooth. Safari (and every browser on iPhone and iPad) and Firefox do not support it. Use Chrome or Edge on a computer or Android.'
			};
		}
		if (typeof isSecureContext !== 'undefined' && !isSecureContext) {
			return { supported: false, reason: 'Web Bluetooth requires HTTPS (a secure context).' };
		}
		if (bt.getAvailability && !(await bt.getAvailability())) {
			return { supported: false, reason: 'Bluetooth is turned off or no adapter is available.' };
		}
		return { supported: true };
	}

	getConnectionCapabilities(): ConnectionCapabilities {
		return { method: 'bluetooth', realCamera: true, canDiscover: true };
	}

	get selected(): DiscoveredDevice | null {
		return this.device ? { id: this.device.id, name: this.device.name ?? 'Unnamed device' } : null;
	}

	/** Opens the browser's chooser. Must run from a user gesture. */
	async discover(opts: { allDevices?: boolean } = {}): Promise<DiscoveredDevice[]> {
		const bt = getBluetooth();
		if (!bt) throw new UnsupportedError('Web Bluetooth is not available in this browser.');
		const device = await bt.requestDevice(
			opts.allDevices
				? {
						acceptAllDevices: true,
						optionalServices: FUJIFILM_OPTIONAL_SERVICES,
						// Chrome only reports manufacturer data for company IDs it was asked for.
						optionalManufacturerData: [FUJIFILM_COMPANY_ID]
					}
				: {
						filters: [{ manufacturerData: [{ companyIdentifier: FUJIFILM_COMPANY_ID }] }],
						optionalServices: FUJIFILM_OPTIONAL_SERVICES
					}
		);
		this.device = device;
		writeLocal(BLE_DEVICE_KEY, device.id);
		this.token = await this.readToken(device);
		appLogger.info(
			'bluetooth',
			`Selected ${device.name ?? device.id}${this.token ? ' (pairing token received)' : ''}.`
		);
		return [this.selected!];
	}

	/**
	 * Restores a previously permitted BluetoothDevice across page reloads via getDevices(),
	 * avoiding the requestDevice() chooser when the browser remembers the permission.
	 */
	async restore(): Promise<boolean> {
		if (this.device) return true;
		const bt = getBluetooth();
		if (!bt?.getDevices) return false;
		try {
			const devices = await bt.getDevices();
			if (!devices.length) return false;
			const savedId = readLocal(BLE_DEVICE_KEY, z.string(), '');
			const match = (savedId && devices.find((d) => d.id === savedId)) || devices[0];
			this.device = match;
			return true;
		} catch {
			return false;
		}
	}

	/** Older firmware advertises a pairing token; reading adverts needs watchAdvertisements(). */
	private async readToken(device: BluetoothDevice): Promise<Bytes | null> {
		if (!device.watchAdvertisements) return null;
		const ac = new AbortController();
		try {
			return await new Promise<Bytes | null>((resolve) => {
				const done = (t: Bytes | null) => {
					ac.abort();
					resolve(t);
				};
				device.addEventListener(
					'advertisementreceived',
					(e) => {
						const data = e.manufacturerData.get(FUJIFILM_COMPANY_ID);
						if (data) appLogger.info('bluetooth', `Advertisement data: ${hex(data)}`);
						done(tokenFromManufacturerData(data));
					},
					{ signal: ac.signal }
				);
				setTimeout(() => done(null), 1500);
				device.watchAdvertisements({ signal: ac.signal }).catch(() => done(null));
			});
		} catch {
			return null;
		}
	}

	async connect(options: ConnectOptions): Promise<CameraAdapter> {
		if (!this.device) await this.restore();
		const device = this.device;
		if (!device) throw new UnsupportedError('Scan and choose your camera first.');
		writeLocal(BLE_DEVICE_KEY, device.id);
		this.status = 'connecting';
		this.closing = false;
		try {
			if (device.gatt?.connected) {
				device.gatt.disconnect();
				await new Promise((r) => setTimeout(r, 150));
			}
			const camera = await connectFujifilm(device, {
				identity: bleIdentity(),
				token: this.token,
				signal: options.signal,
				log: (level, message) => appLogger[level]('bluetooth', message)
			});
			device.addEventListener(
				'gattserverdisconnected',
				() => {
					this.status = 'disconnected';
					if (!this.closing) this.onConnectionLost?.('The camera closed the Bluetooth link.');
				},
				{ once: true }
			);
			camera.onClose = () => (this.closing = true);
			this.status = 'connected';
			return camera;
		} catch (e) {
			this.status = 'error';
			if (device.gatt?.connected) device.gatt.disconnect();
			// Report cancel/timeout as such, not as a GATT failure that gets retried.
			if (options.signal?.aborted) throw options.signal.reason;
			throw e;
		}
	}

	async disconnect() {
		this.closing = true;
		if (this.device?.gatt?.connected) this.device.gatt.disconnect();
		this.status = 'disconnected';
	}

	getConnectionStatus(): ConnectionStatus {
		return this.status;
	}
}

/**
 * USB cable via the local bridge (bridge/usb-bridge.ts, started by `pnpm dev`). Real camera:
 * lists and downloads photos from the card. Computer only; the bridge cannot run on a phone.
 */
export class UsbConnectionAdapter implements ConnectionAdapter {
	readonly id = 'usb' as const;
	readonly label = 'USB cable';
	/** The first status call reads the camera summary, which takes a few seconds. */
	readonly minTimeoutMs = 30_000;
	onConnectionLost?: (reason: string) => void;

	private status: ConnectionStatus = 'disconnected';
	private watch: ReturnType<typeof setInterval> | null = null;

	async isSupported(): Promise<SupportResult> {
		if (typeof window === 'undefined') return { supported: false, reason: 'Not in a browser.' };
		try {
			if (await bridgeStatus()) return { supported: true };
		} catch (e) {
			return { supported: false, reason: e instanceof Error ? e.message : String(e) };
		}
		return {
			supported: false,
			reason:
				'The USB bridge is not running. On a computer, start FujiConnect with `pnpm dev` (it starts the bridge) or run `pnpm bridge`. Phones cannot use USB.'
		};
	}

	getConnectionCapabilities(): ConnectionCapabilities {
		return { method: 'usb', realCamera: true, canDiscover: false };
	}

	async discover(): Promise<DiscoveredDevice[]> {
		return [];
	}

	async connect(): Promise<CameraAdapter> {
		this.status = 'connecting';
		const s = await bridgeStatus();
		if (!s?.connected || !s.camera) {
			this.status = 'error';
			throw new UnsupportedError(
				'No camera found on USB. Connect it with a data cable, turn it on, and set its USB / PC connection mode to card reader.'
			);
		}
		this.status = 'connected';
		appLogger.info('usb', `Found ${s.camera.model} on USB.`);
		// Notice the cable being pulled or the camera switching off.
		this.watch = setInterval(() => {
			void bridgeStatus()
				.catch(() => null)
				.then((now) => {
					if (this.status === 'connected' && !now?.connected) {
						this.stopWatch();
						this.status = 'disconnected';
						this.onConnectionLost?.('The camera is no longer on USB.');
					}
				});
		}, 5000);
		return new UsbCamera(s.camera);
	}

	private stopWatch() {
		if (this.watch) clearInterval(this.watch);
		this.watch = null;
	}

	async disconnect() {
		this.stopWatch();
		this.status = 'disconnected';
	}

	getConnectionStatus(): ConnectionStatus {
		return this.status;
	}
}

/** SIMULATION ONLY. Connects to MockCameraAdapter; never to hardware. */
export class SimulationConnectionAdapter implements ConnectionAdapter {
	readonly id = 'simulation' as const;
	readonly label = 'Simulation Mode';
	onConnectionLost?: (reason: string) => void;

	private status: ConnectionStatus = 'disconnected';
	private camera: MockCameraAdapter | null = null;

	constructor(private readonly delayMs = 1200) {}

	async isSupported(): Promise<SupportResult> {
		return { supported: true };
	}

	getConnectionCapabilities(): ConnectionCapabilities {
		return { method: 'simulation', realCamera: false, canDiscover: false };
	}

	async discover(): Promise<DiscoveredDevice[]> {
		return [{ id: 'simulated', name: 'Simulated Camera' }];
	}

	async connect(options: ConnectOptions): Promise<CameraAdapter> {
		this.status = 'connecting';
		await wait(this.delayMs, options.signal);
		if (options.simulateFailure) {
			this.status = 'error';
			throw new Error('Simulated connection failure.');
		}
		const camera = new MockCameraAdapter();
		await camera.initialize();
		await camera.connect();
		this.camera = camera;
		this.status = 'connected';
		return camera;
	}

	async disconnect() {
		await this.camera?.disconnect();
		this.camera = null;
		this.status = 'disconnected';
	}

	getConnectionStatus() {
		return this.status;
	}

	/** Simulates the camera dropping off the network (e.g. it went to sleep). */
	simulateDrop() {
		if (this.status !== 'connected') return;
		void this.camera?.disconnect();
		this.status = 'disconnected';
		this.onConnectionLost?.('Simulated signal loss.');
	}
}

const asError = (r: unknown) => (r instanceof Error ? r : new Error(String(r)));

function wait(ms: number, signal?: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		if (signal?.aborted) return reject(asError(signal.reason));
		const t = setTimeout(resolve, ms);
		signal?.addEventListener('abort', () => {
			clearTimeout(t);
			reject(asError(signal.reason));
		});
	});
}

export function createAdapters(): Record<ConnectionMethod, ConnectionAdapter> {
	return {
		usb: new UsbConnectionAdapter(),
		'wifi-direct': new WifiConnectionAdapter('wifi-direct'),
		'wifi-network': new WifiConnectionAdapter('wifi-network'),
		bluetooth: new BluetoothConnectionAdapter(),
		simulation: new SimulationConnectionAdapter()
	};
}
